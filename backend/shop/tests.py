from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase
import uuid
from .models import Order, Product

User = get_user_model()

class ShopRulesTests(APITestCase):
    def setUp(self):
        self.customer = User.objects.create_user(username="buyer", password="strong-pass-1")
        self.other = User.objects.create_user(username="other", password="strong-pass-1")
        self.admin = User.objects.create_superuser(username="admin", email="admin@example.test", password="strong-pass-1")
        self.product = Product.objects.create(name="Desk Lamp", price="850.00", stock=3)
    def test_customer_can_place_order_and_stock_is_reduced(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post("/api/orders/", {"items": [{"product_id": self.product.id, "quantity": 2}]}, format="json")
        self.assertEqual(response.status_code, 201)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 1)
    def test_order_accepts_matching_price_quote(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 2, "expected_unit_price": "850.00"}],
        }, format="json")
        self.assertEqual(response.status_code, 201)
        self.assertEqual(response.data["total"], "1700.00")
    def test_order_rejects_changed_price_without_reserving_stock(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 2, "expected_unit_price": "800.00"}],
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("Price changed", str(response.data))
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)
        self.assertEqual(self.product.order_items.count(), 0)

    def test_order_rejects_insufficient_stock_without_reserving_stock(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 4, "expected_unit_price": "850.00"}],
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("Not enough stock", str(response.data))
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)
        self.assertEqual(self.product.order_items.count(), 0)

    def test_retry_after_lost_response_replays_order_without_deducting_stock_twice(self):
        self.client.force_authenticate(self.customer)
        key = str(uuid.uuid4())
        payload = {"items": [{"product_id": self.product.id, "quantity": 2, "expected_unit_price": "850.00"}]}
        first = self.client.post("/api/orders/", payload, format="json", HTTP_IDEMPOTENCY_KEY=key)
        replay = self.client.post("/api/orders/", payload, format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.product.refresh_from_db()
        self.assertEqual(first.status_code, 201)
        self.assertEqual(replay.status_code, 200)
        self.assertEqual(replay.data["id"], first.data["id"])
        self.assertEqual(Order.objects.filter(user=self.customer).count(), 1)
        self.assertEqual(self.product.order_items.count(), 1)
        self.assertEqual(self.product.stock, 1)

    def test_idempotency_key_rejects_a_changed_payload_without_side_effects(self):
        self.client.force_authenticate(self.customer)
        key = str(uuid.uuid4())
        first = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 1, "expected_unit_price": "850.00"}],
        }, format="json", HTTP_IDEMPOTENCY_KEY=key)
        changed = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 2, "expected_unit_price": "850.00"}],
        }, format="json", HTTP_IDEMPOTENCY_KEY=key)
        self.product.refresh_from_db()
        self.assertEqual(first.status_code, 201)
        self.assertEqual(changed.status_code, 409)
        self.assertEqual(Order.objects.filter(user=self.customer).count(), 1)
        self.assertEqual(self.product.stock, 2)
        self.assertEqual(self.product.order_items.count(), 1)

    def test_order_rejects_invalid_idempotency_key(self):
        self.client.force_authenticate(self.customer)
        response = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 1}],
        }, format="json", HTTP_IDEMPOTENCY_KEY="not-a-uuid")
        self.assertEqual(response.status_code, 400)
        self.assertEqual(Order.objects.count(), 0)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)

    def test_order_rejects_inactive_product_without_reserving_stock(self):
        self.client.force_authenticate(self.customer)
        self.product.active = False
        self.product.save(update_fields=["active"])
        response = self.client.post("/api/orders/", {
            "items": [{"product_id": self.product.id, "quantity": 1, "expected_unit_price": "850.00"}],
        }, format="json")
        self.assertEqual(response.status_code, 400)
        self.assertIn("unavailable", str(response.data))
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 3)
        self.assertEqual(self.product.order_items.count(), 0)

    def test_customer_cannot_change_order_status(self):
        order = Order.objects.create(user=self.other)
        self.client.force_authenticate(self.customer)
        response = self.client.patch(f"/api/orders/{order.id}/", {"status": "shipped"}, format="json")
        self.assertNotEqual(response.status_code, 200)
    def test_customer_sees_only_own_orders(self):
        Order.objects.create(user=self.other)
        self.client.force_authenticate(self.customer)
        response = self.client.get("/api/orders/")
        self.assertEqual(response.data, [])
    def test_staff_can_update_product_stock(self):
        self.client.force_authenticate(self.admin)
        response = self.client.patch(f"/api/products/{self.product.id}/", {"stock": 9}, format="json")
        self.assertEqual(response.status_code, 200)
        self.product.refresh_from_db()
        self.assertEqual(self.product.stock, 9)
