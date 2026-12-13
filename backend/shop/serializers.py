from rest_framework import serializers
from .models import Order, OrderItem, Product

class ProductSerializer(serializers.ModelSerializer):
    sales_count = serializers.SerializerMethodField()

    class Meta:
        model = Product
        fields = ("id", "name", "description", "category", "price", "stock", "active", "created_at", "sales_count")
        read_only_fields = ("id", "created_at")

    def get_sales_count(self, product):
        return getattr(product, "sales_count", 0)

class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ("id", "product", "product_name", "unit_price", "quantity")

class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)
    customer = serializers.CharField(source="user.username", read_only=True)
    class Meta:
        model = Order
        fields = ("id", "customer", "status", "total", "created_at", "items")
