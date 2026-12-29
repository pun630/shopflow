from django.contrib.auth import get_user_model
from rest_framework.test import APITestCase


User = get_user_model()


class AccountFlowTests(APITestCase):
    def test_registration_creates_user_with_hashed_password(self):
        response = self.client.post("/api/auth/register/", {
            "username": "shopper@example.test",
            "email": "shopper@example.test",
            "password": "local-test-pass-1",
        }, format="json")

        self.assertEqual(response.status_code, 201)
        user = User.objects.get(username="shopper@example.test")
        self.assertEqual(user.email, "shopper@example.test")
        self.assertTrue(user.check_password("local-test-pass-1"))
        self.assertNotIn("password", response.data)

    def test_email_login_returns_token_and_auth_me_returns_same_user(self):
        user = User.objects.create_user(
            username="shopper@example.test",
            email="shopper@example.test",
            password="local-test-pass-1",
        )

        response = self.client.post("/api/auth/login/", {
            "username": user.email,
            "password": "local-test-pass-1",
        }, format="json")

        self.assertEqual(response.status_code, 200)
        self.assertIn("token", response.data)
        self.client.credentials(HTTP_AUTHORIZATION=f"Token {response.data['token']}")
        profile = self.client.get("/api/auth/me/")
        self.assertEqual(profile.status_code, 200)
        self.assertEqual(profile.data["id"], user.id)
        self.assertEqual(profile.data["email"], user.email)

    def test_login_rejects_wrong_password(self):
        User.objects.create_user(username="shopper", password="local-test-pass-1")

        response = self.client.post("/api/auth/login/", {
            "username": "shopper",
            "password": "wrong-password",
        }, format="json")

        self.assertEqual(response.status_code, 400)

    def test_registration_rejects_password_shorter_than_eight_characters(self):
        response = self.client.post("/api/auth/register/", {
            "username": "shopper@example.test",
            "email": "shopper@example.test",
            "password": "short",
        }, format="json")

        self.assertEqual(response.status_code, 400)
        self.assertFalse(User.objects.filter(username="shopper@example.test").exists())
