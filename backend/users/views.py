from django.conf import settings
from django.contrib.auth import authenticate
from django.contrib.auth.models import User
from django.contrib.auth.password_validation import validate_password
from django.contrib.auth.tokens import default_token_generator
from django.core.exceptions import ValidationError as DjangoValidationError
from django.core.mail import send_mail
from django.template.loader import render_to_string
from django.utils import timezone
from django.utils.encoding import force_bytes, force_str
from django.utils.http import urlsafe_base64_decode, urlsafe_base64_encode
from rest_framework import status
from rest_framework.authtoken.models import Token
from rest_framework.decorators import api_view, permission_classes, throttle_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response
from rest_framework.throttling import SimpleRateThrottle
from rest_framework.views import APIView

from calendar_app.models import Event
from focus.models import StudySession
from notes.models import Note
from tasks.models import Subject, Task

from .models import UserProfile
from .serializers import (ChangePasswordSerializer, DeleteAccountSerializer,
                          LoginSerializer, PasswordResetConfirmSerializer,
                          PasswordResetRequestSerializer, ProfileSerializer,
                          RegisterSerializer)


class AuthThrottle(SimpleRateThrottle):
    """Limits sign-up / log-in / reset attempts per IP (rate: DEFAULT_THROTTLE_RATES['auth'])."""
    scope = 'auth'

    def get_cache_key(self, request, view):
        return self.cache_format % {'scope': self.scope, 'ident': self.get_ident(request)}


def _auth_payload(user):
    token, _ = Token.objects.get_or_create(user=user)
    profile, _ = UserProfile.objects.get_or_create(user=user)
    return {'token': token.key, 'profile': ProfileSerializer(profile).data}


def _password_errors(password, user=None):
    try:
        validate_password(password, user)
    except DjangoValidationError as e:
        return list(e.messages)
    return None


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def register(request):
    serializer = RegisterSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    user = serializer.save()
    return Response(_auth_payload(user), status=status.HTTP_201_CREATED)


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def login(request):
    serializer = LoginSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    username = serializer.validated_data['username'].strip()
    # allow logging in with the email address as well
    if '@' in username:
        match = User.objects.filter(email__iexact=username).first()
        if match:
            username = match.username
    user = authenticate(username=username, password=serializer.validated_data['password'])
    if user is None:
        return Response({'detail': 'Wrong username or password.'}, status=status.HTTP_400_BAD_REQUEST)
    user.last_login = timezone.now()
    user.save(update_fields=['last_login'])
    return Response(_auth_payload(user))


@api_view(['POST'])
def logout(request):
    Token.objects.filter(user=request.user).delete()
    return Response({'detail': 'Logged out.'})


@api_view(['POST'])
def change_password(request):
    serializer = ChangePasswordSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    if not request.user.check_password(serializer.validated_data['old_password']):
        return Response({'old_password': ['Current password is incorrect.']}, status=status.HTTP_400_BAD_REQUEST)
    errors = _password_errors(serializer.validated_data['new_password'], request.user)
    if errors:
        return Response({'new_password': errors}, status=status.HTTP_400_BAD_REQUEST)
    request.user.set_password(serializer.validated_data['new_password'])
    request.user.save()
    Token.objects.filter(user=request.user).delete()
    token = Token.objects.create(user=request.user)
    return Response({'token': token.key})


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def password_reset_request(request):
    """Emails a reset link. Always answers the same way so nobody can probe which emails exist."""
    serializer = PasswordResetRequestSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    email = serializer.validated_data['email']
    for user in User.objects.filter(email__iexact=email, is_active=True):
        uid = urlsafe_base64_encode(force_bytes(user.pk))
        token = default_token_generator.make_token(user)
        link = f'{settings.FRONTEND_URL}/reset-password?uid={uid}&token={token}'
        context = {'user': user, 'link': link, 'hours': settings.PASSWORD_RESET_TIMEOUT // 3600}
        send_mail(
            subject='Reset your Smart Study password',
            message=render_to_string('emails/password_reset.txt', context),
            html_message=render_to_string('emails/password_reset.html', context),
            from_email=settings.DEFAULT_FROM_EMAIL,
            recipient_list=[user.email],
            fail_silently=False,
        )
    return Response({'detail': 'If an account uses this email, a reset link is on its way.'})


@api_view(['POST'])
@permission_classes([AllowAny])
@throttle_classes([AuthThrottle])
def password_reset_confirm(request):
    serializer = PasswordResetConfirmSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    data = serializer.validated_data
    try:
        user = User.objects.get(pk=force_str(urlsafe_base64_decode(data['uid'])))
    except (User.DoesNotExist, ValueError, TypeError, OverflowError):
        user = None
    if user is None or not default_token_generator.check_token(user, data['token']):
        return Response({'detail': 'This reset link is invalid or has expired. Ask for a new one.'},
                        status=status.HTTP_400_BAD_REQUEST)
    errors = _password_errors(data['new_password'], user)
    if errors:
        return Response({'new_password': errors}, status=status.HTTP_400_BAD_REQUEST)
    user.set_password(data['new_password'])
    user.save()
    Token.objects.filter(user=user).delete()
    return Response(_auth_payload(user))


@api_view(['POST'])
def delete_account(request):
    """Permanently deletes the user and everything they created."""
    serializer = DeleteAccountSerializer(data=request.data)
    serializer.is_valid(raise_exception=True)
    if not request.user.check_password(serializer.validated_data['password']):
        return Response({'password': ['Password is incorrect.']}, status=status.HTTP_400_BAD_REQUEST)
    request.user.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
def export_data(request):
    """Everything stored about the user, as one JSON document."""
    u = request.user
    profile, _ = UserProfile.objects.get_or_create(user=u)
    values = lambda qs, *f: list(qs.values(*f))
    data = {
        'exported_at': timezone.now(),
        'account': {'username': u.username, 'email': u.email, 'date_joined': u.date_joined,
                    'last_login': u.last_login},
        'profile': ProfileSerializer(profile).data,
        'subjects': values(Subject.objects.filter(user=u), 'id', 'name', 'color', 'created_at'),
        'tasks': values(Task.objects.filter(user=u), 'id', 'title', 'description', 'priority', 'due_date',
                        'completed', 'completed_at', 'created_at', 'subject_id'),
        'notes': values(Note.objects.filter(user=u), 'id', 'title', 'content', 'color', 'pinned', 'link',
                        'subject_id', 'created', 'updated'),
        'events': values(Event.objects.filter(user=u), 'id', 'title', 'date', 'start_time', 'end_time',
                         'kind', 'description'),
        'study_sessions': values(StudySession.objects.filter(user=u), 'id', 'minutes', 'subject_id',
                                 'task_id', 'created_at'),
    }
    response = Response(data)
    response['Content-Disposition'] = f'attachment; filename="smart-study-{u.username}.json"'
    return response


class MeView(APIView):
    """GET / PATCH the current user's profile."""
    permission_classes = [IsAuthenticated]

    def get_profile(self, request):
        profile, _ = UserProfile.objects.get_or_create(user=request.user)
        return profile

    def get(self, request):
        return Response(ProfileSerializer(self.get_profile(request)).data)

    def patch(self, request):
        serializer = ProfileSerializer(self.get_profile(request), data=request.data, partial=True)
        serializer.is_valid(raise_exception=True)
        serializer.save()
        return Response(serializer.data)
