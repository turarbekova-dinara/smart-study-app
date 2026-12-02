from django.db.models import Q
from django.shortcuts import get_object_or_404
from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from .models import Note
from .serializers import NoteSerializer


@api_view(['GET', 'POST'])
def notes_list(request):
    """GET /api/notes/?search=&subject=  ·  POST /api/notes/"""
    if request.method == 'GET':
        notes = Note.objects.filter(user=request.user).select_related('subject')
        search = request.query_params.get('search')
        if search:
            notes = notes.filter(Q(title__icontains=search) | Q(content__icontains=search))
        subject = request.query_params.get('subject')
        if subject:
            notes = notes.filter(subject_id=subject)
        return Response(NoteSerializer(notes, many=True, context={'request': request}).data)

    serializer = NoteSerializer(data=request.data, context={'request': request})
    serializer.is_valid(raise_exception=True)
    serializer.save(user=request.user)
    return Response(serializer.data, status=status.HTTP_201_CREATED)


@api_view(['GET', 'PUT', 'PATCH', 'DELETE'])
def note_detail(request, pk):
    note = get_object_or_404(Note, pk=pk, user=request.user)
    if request.method == 'GET':
        return Response(NoteSerializer(note, context={'request': request}).data)
    if request.method == 'DELETE':
        note.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = NoteSerializer(note, data=request.data, partial=request.method == 'PATCH',
                                context={'request': request})
    serializer.is_valid(raise_exception=True)
    serializer.save()
    return Response(serializer.data)
