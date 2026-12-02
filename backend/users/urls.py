from django.urls import path

from .views import (MeView, change_password, delete_account, export_data, login,
                    logout, password_reset_confirm, password_reset_request,
                    register)

urlpatterns = [
    path('register/', register),
    path('login/', login),
    path('logout/', logout),
    path('password/', change_password),
    path('password-reset/', password_reset_request),
    path('password-reset/confirm/', password_reset_confirm),
    path('me/', MeView.as_view()),
    path('me/export/', export_data),
    path('me/delete/', delete_account),
]
