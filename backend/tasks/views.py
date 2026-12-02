from django.db.models import Count, Q
from django.shortcuts import get_object_or_404
from django.utils import timezone
from rest_framework import generics, status
from rest_framework.response import Response
from rest_framework.views import APIView

from .models import Subject, Task
from .serializers import SubjectSerializer, TaskSerializer


class TaskListCreateView(APIView):
    """GET /api/tasks/?status=active|done&subject=<id>&search=<q>  ·  POST /api/tasks/"""

    def get(self, request):
        tasks = Task.objects.filter(user=request.user).select_related('subject')
        state = request.query_params.get('status')
        if state == 'active':
            tasks = tasks.filter(completed=False)
        elif state == 'done':
            tasks = tasks.filter(completed=True)
        subject = request.query_params.get('subject')
        if subject:
            tasks = tasks.filter(subject_id=subject)
        search = request.query_params.get('search')
        if search:
            tasks = tasks.filter(Q(title__icontains=search) | Q(description__icontains=search))
        return Response(TaskSerializer(tasks, many=True, context={'request': request}).data)

    def post(self, request):
        serializer = TaskSerializer(data=request.data, context={'request': request})
        serializer.is_valid(raise_exception=True)
        serializer.save(user=request.user)
        return Response(serializer.data, status=status.HTTP_201_CREATED)


class TaskDetailView(APIView):
    """GET / PUT / PATCH / DELETE /api/tasks/<id>/"""

    def get_object(self, request, pk):
        return get_object_or_404(Task, pk=pk, user=request.user)

    def get(self, request, pk):
        return Response(TaskSerializer(self.get_object(request, pk), context={'request': request}).data)

    def _update(self, request, pk, partial):
        task = self.get_object(request, pk)
        was_completed = task.completed
        serializer = TaskSerializer(task, data=request.data, partial=partial, context={'request': request})
        serializer.is_valid(raise_exception=True)
        completed = serializer.validated_data.get('completed', was_completed)
        extra = {}
        if completed and not was_completed:
            extra['completed_at'] = timezone.now()
        elif not completed and was_completed:
            extra['completed_at'] = None
        serializer.save(**extra)
        return Response(serializer.data)

    def put(self, request, pk):
        return self._update(request, pk, partial=False)

    def patch(self, request, pk):
        return self._update(request, pk, partial=True)

    def delete(self, request, pk):
        self.get_object(request, pk).delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


class SubjectListCreateView(generics.ListCreateAPIView):
    serializer_class = SubjectSerializer

    def get_queryset(self):
        return Subject.objects.filter(user=self.request.user).annotate(
            task_count=Count('tasks', filter=Q(tasks__completed=False)))

    def perform_create(self, serializer):
        serializer.save(user=self.request.user)


class SubjectDetailView(generics.RetrieveUpdateDestroyAPIView):
    serializer_class = SubjectSerializer

    def get_queryset(self):
        return Subject.objects.filter(user=self.request.user).annotate(
            task_count=Count('tasks', filter=Q(tasks__completed=False)))
