import hashlib
import json
import uuid
from decimal import Decimal, InvalidOperation
from django.db import IntegrityError, transaction
from django.db.models import Q, Sum
from django.db.models.functions import Coalesce
from rest_framework import permissions, status, viewsets
from rest_framework.decorators import action
from rest_framework.exceptions import ValidationError
from rest_framework.response import Response
from .models import Order, OrderItem, Product
from .serializers import OrderSerializer, ProductSerializer

class ProductViewSet(viewsets.ModelViewSet):
    serializer_class = ProductSerializer
    def get_queryset(self):
        qs = Product.objects.all().order_by("name")
        if self.request.user.is_staff:
            return qs
        return qs.filter(active=True)
    def get_permissions(self):
        if self.action in ("list", "retrieve", "popular"):
            return [permissions.AllowAny()]
        return [permissions.IsAdminUser()]

    @action(detail=False, methods=["get"])
    def popular(self, request):
        completed_orders = (
            Order.Status.PLACED,
            Order.Status.PROCESSING,
            Order.Status.SHIPPED,
            Order.Status.COMPLETED,
        )
        products = self.get_queryset().annotate(
            sales_count=Coalesce(
                Sum(
                    "order_items__quantity",
                    filter=Q(order_items__order__status__in=completed_orders),
                ),
                0,
            ),
        ).order_by("-sales_count", "-created_at", "name")
        return Response(self.get_serializer(products, many=True).data)

class OrderViewSet(viewsets.ModelViewSet):
    serializer_class = OrderSerializer
    http_method_names = ["get", "post", "patch", "head", "options"]
    def get_queryset(self):
        qs = Order.objects.prefetch_related("items").select_related("user").order_by("-created_at")
        return qs if self.request.user.is_staff else qs.filter(user=self.request.user)
    def get_permissions(self):
        if self.action in ("list", "retrieve", "create"):
            return [permissions.IsAuthenticated()]
        return [permissions.IsAdminUser()]
    def create(self, request, *args, **kwargs):
        items = request.data.get("items", [])
        if not isinstance(items, list) or not items:
            raise ValidationError({"items": "Add at least one product."})
        raw_key = request.headers.get("Idempotency-Key")
        idempotency_key = None
        fingerprint = ""
        if raw_key:
            try:
                idempotency_key = uuid.UUID(raw_key)
            except (ValueError, TypeError, AttributeError):
                raise ValidationError({"Idempotency-Key": "Provide a valid UUID."})
            canonical_items = json.dumps(items, sort_keys=True, separators=(",", ":"), ensure_ascii=True)
            fingerprint = hashlib.sha256(canonical_items.encode("utf-8")).hexdigest()
            existing = Order.objects.filter(user=request.user, idempotency_key=idempotency_key).first()
            if existing:
                if existing.idempotency_fingerprint != fingerprint:
                    return Response({"detail": "This checkout key was already used for different order items."}, status=status.HTTP_409_CONFLICT)
                return Response(self.get_serializer(existing).data, status=status.HTTP_200_OK)
        try:
            with transaction.atomic():
                order = Order.objects.create(
                    user=request.user,
                    idempotency_key=idempotency_key,
                    idempotency_fingerprint=fingerprint,
                )
                total = Decimal("0.00")
                for entry in items:
                    product = Product.objects.select_for_update().get(pk=entry["product_id"], active=True)
                    quantity = int(entry.get("quantity", 0))
                    if quantity < 1:
                        raise ValidationError({"items": "Quantity must be at least 1."})
                    if "expected_unit_price" in entry:
                        try:
                            expected_price = Decimal(str(entry["expected_unit_price"]))
                        except (InvalidOperation, TypeError, ValueError):
                            raise ValidationError({"items": "Each item needs a valid expected_unit_price."})
                        if not expected_price.is_finite():
                            raise ValidationError({"items": "Each item needs a valid expected_unit_price."})
                        if expected_price != product.price:
                            raise ValidationError({"items": f"Price changed for {product.name}. Review the new total before placing your order."})
                    if product.stock < quantity:
                        raise ValidationError({"items": f"Not enough stock for {product.name}."})
                    product.stock -= quantity
                    product.save(update_fields=["stock"])
                    OrderItem.objects.create(order=order, product=product, product_name=product.name, unit_price=product.price, quantity=quantity)
                    total += product.price * quantity
                order.total = total
                order.save(update_fields=["total"])
        except Product.DoesNotExist:
            raise ValidationError({"items": "A product is unavailable."})
        except IntegrityError:
            if not idempotency_key:
                raise
            existing = Order.objects.filter(user=request.user, idempotency_key=idempotency_key).first()
            if not existing:
                raise
            if existing.idempotency_fingerprint != fingerprint:
                return Response({"detail": "This checkout key was already used for different order items."}, status=status.HTTP_409_CONFLICT)
            return Response(self.get_serializer(existing).data, status=status.HTTP_200_OK)
        except (KeyError, TypeError, ValueError, InvalidOperation):
            raise ValidationError({"items": "Each item needs a valid product_id and quantity."})
        return Response(self.get_serializer(order).data, status=status.HTTP_201_CREATED)
    def partial_update(self, request, *args, **kwargs):
        order = self.get_object()
        new_status = request.data.get("status")
        valid = {choice for choice, _label in Order.Status.choices}
        if new_status not in valid:
            raise ValidationError({"status": "Choose a valid order status."})
        order.status = new_status
        order.save(update_fields=["status"])
        return Response(self.get_serializer(order).data)
