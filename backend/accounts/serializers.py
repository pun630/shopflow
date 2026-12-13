from django.contrib.auth import get_user_model
from django.contrib.auth import authenticate
from django.utils.translation import gettext_lazy as _
from rest_framework import serializers

User = get_user_model()


class LoginSerializer(serializers.Serializer):
    username = serializers.CharField(label=_("Username or email"), write_only=True)
    password = serializers.CharField(label=_("Password"), style={"input_type": "password"}, write_only=True)

    def validate(self, attrs):
        identifier = attrs["username"].strip()
        request = self.context.get("request")
        user = authenticate(request=request, username=identifier, password=attrs["password"])

        if user is None and "@" in identifier:
            account = User.objects.filter(email__iexact=identifier).first()
            if account:
                user = authenticate(request=request, username=account.get_username(), password=attrs["password"])

        if user is None:
            raise serializers.ValidationError(_("Enter a valid username or email and password."))

        return {"user": user}

class RegisterSerializer(serializers.ModelSerializer):
    password = serializers.CharField(write_only=True, min_length=8)
    class Meta:
        model = User
        fields = ("id", "username", "email", "password")
    def create(self, validated_data):
        return User.objects.create_user(**validated_data)

class UserSerializer(serializers.ModelSerializer):
    class Meta:
        model = User
        fields = ("id", "username", "email", "is_staff")
