from django.urls import path

from .views import (SubjectDetailView, SubjectListCreateView, TaskDetailView,
                    TaskListCreateView)

urlpatterns = [
    path('tasks/', TaskListCreateView.as_view()),
    path('tasks/<int:pk>/', TaskDetailView.as_view()),
    path('subjects/', SubjectListCreateView.as_view()),
    path('subjects/<int:pk>/', SubjectDetailView.as_view()),
]
