import { ServiceUnavailableException } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { chmod, lstat, mkdir, writeFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

export interface AuthMail {
  to: string;
  action: 'verify' | 'reset' | 'password-changed';
  url: string;
  locale?: string;
}

// Plain text deliberately avoids email trackers and redirect wrappers around secret links.
const COPY: Record<
  string,
  {
    verify: string;
    reset: string;
    changed: string;
    verifyBody: string;
    resetBody: string;
    changedBody: string;
    ignore: string;
  }
> = {
  en: {
    verify: 'Confirm your email — Typica',
    reset: 'Reset your password — Typica',
    changed: 'Your password was changed — Typica',
    verifyBody:
      'Confirm the email for the Typica account you created. Open this link in the browser where you signed in, then choose Confirm email:',
    resetBody: 'Choose a new password for your Typica account using this one-time link:',
    changedBody:
      'The password for your Typica account was changed and all sessions were signed out. If this was not you, open Typica and request a new password reset:',
    ignore:
      'If you did not request this, ignore this email. Do not share this link. Typica will never ask you to send your password.',
  },
  ru: {
    verify: 'Подтвердите почту — Typica',
    reset: 'Смена пароля — Typica',
    changed: 'Ваш пароль изменён — Typica',
    verifyBody:
      'Подтвердите почту аккаунта Typica, который вы создали. Откройте ссылку в браузере, где вы вошли, и нажмите «Подтвердить почту»:',
    resetBody: 'Установите новый пароль аккаунта Typica по одноразовой ссылке:',
    changedBody:
      'Пароль вашего аккаунта Typica изменён, все сеансы завершены. Если это были не вы, откройте Typica и запросите смену пароля:',
    ignore:
      'Если вы не запрашивали это письмо, проигнорируйте его. Не передавайте ссылку другим. Typica никогда не просит прислать пароль.',
  },
  es: {
    verify: 'Confirma tu correo — Typica',
    reset: 'Restablece tu contraseña — Typica',
    changed: 'Tu contraseña ha cambiado — Typica',
    verifyBody:
      'Confirma el correo de la cuenta de Typica que creaste. Abre este enlace en el navegador donde iniciaste sesión y pulsa Confirmar correo:',
    resetBody:
      'Elige una nueva contraseña para tu cuenta de Typica con este enlace de un solo uso:',
    changedBody:
      'La contraseña de tu cuenta de Typica ha cambiado y se han cerrado todas las sesiones. Si no fuiste tú, abre Typica y solicita otro cambio de contraseña:',
    ignore:
      'Si no lo solicitaste, ignora este correo. No compartas el enlace. Typica nunca te pedirá que envíes tu contraseña.',
  },
  pt: {
    verify: 'Confirme seu e-mail — Typica',
    reset: 'Redefina sua senha — Typica',
    changed: 'Sua senha foi alterada — Typica',
    verifyBody:
      'Confirme o e-mail da conta Typica que você criou. Abra este link no navegador em que entrou e escolha Confirmar e-mail:',
    resetBody: 'Escolha uma nova senha para sua conta Typica usando este link de uso único:',
    changedBody:
      'A senha da sua conta Typica foi alterada e todas as sessões foram encerradas. Se não foi você, abra a Typica e solicite outra redefinição de senha:',
    ignore:
      'Se você não fez esta solicitação, ignore este e-mail. Não compartilhe o link. A Typica nunca pedirá que envie sua senha.',
  },
  'pt-PT': {
    verify: 'Confirma o teu e-mail — Typica',
    reset: 'Redefine a tua palavra-passe — Typica',
    changed: 'A tua palavra-passe foi alterada — Typica',
    verifyBody:
      'Confirma o e-mail da conta Typica que criaste. Abre esta ligação no navegador onde iniciaste sessão e escolhe Confirmar e-mail:',
    resetBody:
      'Escolhe uma nova palavra-passe para a tua conta Typica com esta ligação de utilização única:',
    changedBody:
      'A palavra-passe da tua conta Typica foi alterada e todas as sessões foram terminadas. Se não foste tu, abre a Typica e solicita outra redefinição:',
    ignore:
      'Se não fizeste este pedido, ignora este e-mail. Não partilhes a ligação. A Typica nunca pede que envies a tua palavra-passe.',
  },
  it: {
    verify: 'Conferma la tua email — Typica',
    reset: 'Reimposta la password — Typica',
    changed: 'La tua password è stata modificata — Typica',
    verifyBody:
      'Conferma l’email dell’account Typica che hai creato. Apri questo link nel browser in cui hai effettuato l’accesso e scegli Conferma email:',
    resetBody: 'Scegli una nuova password per il tuo account Typica con questo link monouso:',
    changedBody:
      'La password del tuo account Typica è stata modificata e tutte le sessioni sono state chiuse. Se non sei stato tu, apri Typica e richiedi un’altra reimpostazione:',
    ignore:
      'Se non hai fatto questa richiesta, ignora questa email. Non condividere il link. Typica non ti chiederà mai di inviare la password.',
  },
  de: {
    verify: 'Bestätige deine E-Mail — Typica',
    reset: 'Passwort zurücksetzen — Typica',
    changed: 'Dein Passwort wurde geändert — Typica',
    verifyBody:
      'Bestätige die E-Mail für das von dir erstellte Typica-Konto. Öffne diesen Link in dem Browser, in dem du angemeldet bist, und wähle E-Mail bestätigen:',
    resetBody: 'Wähle über diesen einmalig gültigen Link ein neues Passwort für dein Typica-Konto:',
    changedBody:
      'Das Passwort für dein Typica-Konto wurde geändert und alle Sitzungen wurden abgemeldet. Falls du das nicht warst, öffne Typica und fordere ein neues Passwort an:',
    ignore:
      'Falls du dies nicht angefordert hast, ignoriere diese E-Mail. Teile den Link nicht. Typica wird dich nie auffordern, dein Passwort zu senden.',
  },
  fr: {
    verify: 'Confirmez votre adresse e-mail — Typica',
    reset: 'Réinitialisez votre mot de passe — Typica',
    changed: 'Votre mot de passe a été modifié — Typica',
    verifyBody:
      'Confirmez l’adresse e-mail du compte Typica que vous avez créé. Ouvrez ce lien dans le navigateur où vous vous êtes connecté, puis choisissez Confirmer l’adresse e-mail :',
    resetBody:
      'Choisissez un nouveau mot de passe pour votre compte Typica avec ce lien à usage unique :',
    changedBody:
      'Le mot de passe de votre compte Typica a été modifié et toutes les sessions ont été fermées. Si vous n’êtes pas à l’origine de ce changement, ouvrez Typica et demandez une nouvelle réinitialisation :',
    ignore:
      'Si vous n’avez pas fait cette demande, ignorez cet e-mail. Ne partagez pas le lien. Typica ne vous demandera jamais d’envoyer votre mot de passe.',
  },
};

export function assertMailConfigured(env: NodeJS.ProcessEnv = process.env): void {
  if (env['NODE_ENV'] !== 'production') return;
  const from = env['AUTH_MAIL_FROM']?.trim() ?? '';
  if (
    env['AUTH_MAIL_PROVIDER'] !== 'resend' ||
    !env['RESEND_API_KEY']?.trim() ||
    !/^(?:[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+|[^<>\r\n]+ <[^\s<>@]+@[^\s<>@]+\.[^\s<>@]+>)$/.test(from)
  )
    throw new ServiceUnavailableException('Email delivery is not configured');
}

export async function sendAuthMail(mail: AuthMail): Promise<void> {
  assertMailConfigured();
  const locale = mail.locale === 'pt-br' ? 'pt' : mail.locale === 'pt-pt' ? 'pt-PT' : mail.locale;
  const copy = COPY[locale ?? 'en'] ?? COPY['en'];
  const subject =
    mail.action === 'verify' ? copy.verify : mail.action === 'reset' ? copy.reset : copy.changed;
  const body =
    mail.action === 'verify'
      ? copy.verifyBody
      : mail.action === 'reset'
        ? copy.resetBody
        : copy.changedBody;
  const text = `${body}\n\n${mail.url}\n\n${mail.action === 'password-changed' ? '' : copy.ignore + '\n\n'}Typica\n`;
  if (process.env['NODE_ENV'] !== 'production') {
    // Development/test never contacts a provider, even if production secrets are inherited.
    const directory = resolve(process.env['AUTH_MAIL_DIR'] ?? join(tmpdir(), 'typica-auth-mail'));
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const stat = await lstat(directory);
    if (!stat.isDirectory() || stat.isSymbolicLink())
      throw new Error('Invalid development mail directory');
    await chmod(directory, 0o700);
    await writeFile(
      join(directory, `${Date.now()}-${randomUUID()}.json`),
      JSON.stringify({ ...mail, subject, text, createdAt: new Date().toISOString() }, null, 2),
      { mode: 0o600, flag: 'wx' },
    );
    return;
  }
  try {
    const response = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env['RESEND_API_KEY']!.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env['AUTH_MAIL_FROM']!.trim(),
        to: [mail.to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(7_000),
      redirect: 'error',
    });
    if (!response.ok) throw new Error('Delivery rejected');
    const result: unknown = await response.json();
    if (!result || typeof result !== 'object' || !('id' in result) || typeof result.id !== 'string')
      throw new Error('Invalid delivery response');
  } catch {
    // Provider responses may contain addresses or message bodies; never forward or log them.
    throw new ServiceUnavailableException('Email delivery is temporarily unavailable');
  }
}
