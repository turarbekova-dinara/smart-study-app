from rest_framework import serializers

from .models import Subject, Task


class SubjectSerializer(serializers.ModelSerializer):
    task_count = serializers.IntegerField(read_only=True, default=0)

    class Meta:
        model = Subject
        fields = ['id', 'name', 'color', 'task_count', 'created_at']
        read_only_fields = ['created_at']

    def validate_name(self, value):
        user = self.context['request'].user
        qs = Subject.objects.filter(user=user, name__iexact=value)
        if self.instance:
            qs = qs.exclude(pk=self.instance.pk)
        if qs.exists():
            raise serializers.ValidationError('You already have a subject with this name.')
        return value


class TaskSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source='subject.name', read_only=True, default=None)
    subject_color = serializers.CharField(source='subject.color', read_only=True, default=None)

    class Meta:
        model = Task
        fields = ['id', 'title', 'description', 'priority', 'due_date', 'completed',
                  'completed_at', 'created_at', 'subject', 'subject_name', 'subject_color']
        read_only_fields = ['completed_at', 'created_at']

    def validate_subject(self, value):
        if value and value.user != self.context['request'].user:
            raise serializers.ValidationError('Unknown subject.')
        return value
