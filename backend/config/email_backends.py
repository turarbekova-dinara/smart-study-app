"""
Email backends that send through an HTTPS API instead of SMTP.

Many hosts (Railway's Free/Hobby plans, for example) block outgoing SMTP ports,
so password-reset emails go through a transactional email service:

    EMAIL_PROVIDER=brevo   EMAIL_API_KEY=xkeysib-...   (free: 300 emails/day, verify one sender address)
    EMAIL_PROVIDER=resend  EMAIL_API_KEY=re_...        (needs your own verified domain to email other people)

No extra Python packages are needed - only the standard library.
"""
import json
import logging
import urllib.error
import urllib.request
from email.utils import parseaddr

from django.conf import settings
from django.core.mail.backends.base import BaseEmailBackend

log = logging.getLogger(__name__)


class _ApiBackend(BaseEmailBackend):
    url = ''

    def headers(self):
        raise NotImplementedError

    def payload(self, message, sender_name, sender_email, html):
        raise NotImplementedError

    def send_messages(self, email_messages):
        sent = 0
        for message in email_messages:
            name, addr = parseaddr(message.from_email or settings.DEFAULT_FROM_EMAIL)
            html = next((c for c, mime in getattr(message, 'alternatives', []) if mime == 'text/html'), None)
            body = json.dumps(self.payload(message, name or 'Smart Study', addr, html)).encode()
            req = urllib.request.Request(self.url, data=body, method='POST',
                                         headers={'Content-Type': 'application/json', 'Accept': 'application/json',
                                                  **self.headers()})
            try:
                with urllib.request.urlopen(req, timeout=15) as res:
                    if 200 <= res.status < 300:
                        sent += 1
            except urllib.error.HTTPError as e:
                detail = e.read().decode(errors='replace')[:300]
                log.error('Email API %s answered %s: %s', self.url, e.code, detail)
                if not self.fail_silently:
                    raise
            except Exception:
                log.exception('Email API %s failed', self.url)
                if not self.fail_silently:
                    raise
        return sent


class BrevoBackend(_ApiBackend):
    url = 'https://api.brevo.com/v3/smtp/email'

    def headers(self):
        return {'api-key': settings.EMAIL_API_KEY}

    def payload(self, message, sender_name, sender_email, html):
        data = {
            'sender': {'name': sender_name, 'email': sender_email},
            'to': [{'email': to} for to in message.to],
            'subject': message.subject,
            'textContent': message.body,
        }
        if html:
            data['htmlContent'] = html
        return data


class ResendBackend(_ApiBackend):
    url = 'https://api.resend.com/emails'

    def headers(self):
        return {'Authorization': f'Bearer {settings.EMAIL_API_KEY}'}

    def payload(self, message, sender_name, sender_email, html):
        data = {
            'from': f'{sender_name} <{sender_email}>',
            'to': list(message.to),
            'subject': message.subject,
            'text': message.body,
        }
        if html:
            data['html'] = html
        return data
