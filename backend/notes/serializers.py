from rest_framework import serializers

from .models import Note


class NoteSerializer(serializers.ModelSerializer):
    subject_name = serializers.CharField(source='subject.name', read_only=True, default=None)

    class Meta:
        model = Note
        fields = ['id', 'title', 'content', 'color', 'pinned', 'link', 'subject',
                  'subject_name', 'created', 'updated']
        read_only_fields = ['created', 'updated']

    def validate_subject(self, value):
        if value and value.user != self.context['request'].user:
            raise serializers.ValidationError('Unknown subject.')
        return value
