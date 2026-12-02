from django.urls import path

from .views import note_detail, notes_list

urlpatterns = [
    path('', notes_list),
    path('<int:pk>/', note_detail),
]
