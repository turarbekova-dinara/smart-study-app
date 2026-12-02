from rest_framework import serializers

from .models import StudySession


class StudySessionSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source='subject.name', read_only=True, default=None)
    task_title = serializers.CharField(source='task.title', read_only=True, default=None)

    class Meta:
        model = StudySession
        fields = ['id', 'minutes', 'subject', 'subject_name', 'task', 'task_title', 'created_at']
        read_only_fields = ['created_at']

    def validate_minutes(self, value):
        if not 1 <= value <= 240:
            raise serializers.ValidationError('Session must be between 1 and 240 minutes.')
        return value

    def validate(self, attrs):
        user = self.context['request'].user
        for key in ('subject', 'task'):
            obj = attrs.get(key)
            if obj and obj.user != user:
                raise serializers.ValidationError({key: 'Unknown item.'})
        return attrs
