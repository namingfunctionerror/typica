import type { Language } from '../../i18n/languages';

export interface AccountSecurityCopy {
  identifier: string;
  displayNameHelp: string;
  passwordHelp: string;
  forgotPassword: string;
  forgotTitle: string;
  forgotIntro: string;
  sendReset: string;
  backToLogin: string;
  resetTitle: string;
  newPassword: string;
  resetPassword: string;
  resetConfirmTitle: string;
  resetConfirmIntro: string;
  resetConfirmCancel: string;
  verifyTitle: string;
  verifyIntro: string;
  verifyEmail: string;
  verifySignIn: string;
  verificationPending: string;
  verificationPendingHint: string;
  resendVerification: string;
  emailVerified: string;
  emailUnverified: string;
  profileTitle: string;
  saveChanges: string;
  signOutOthers: string;
  notVerifiedSettings: string;
  notices: Record<
    | 'verificationSent'
    | 'resetRequested'
    | 'currentResetRequested'
    | 'resetDone'
    | 'profileSaved'
    | 'sessionsRevoked',
    string
  >;
  securityErrors: Record<
    | 'passwordPolicy'
    | 'resetDelivery'
    | 'displayNamePolicy'
    | 'invalidLink'
    | 'wrongAccount'
    | 'update'
    | 'emailDelivery',
    string
  >;
  credentials: string;
}

export const SECURITY_COPY: Record<Language, AccountSecurityCopy> = {
  en: {
    identifier: 'Email or username',
    displayNameHelp: 'Use 3–25 characters. This is how your name appears in Typica.',
    passwordHelp: 'At least 12 characters, including a number and a special character.',
    forgotPassword: 'Forgot password?',
    forgotTitle: 'Reset your password',
    forgotIntro: 'Enter your email or username. We’ll send a reset link if the account exists.',
    sendReset: 'Send reset link',
    backToLogin: 'Back to sign in',
    resetTitle: 'Choose a new password',
    newPassword: 'New password',
    resetPassword: 'Save new password',
    resetConfirmTitle: 'Are you sure you want to reset your password?',
    resetConfirmIntro: 'We’ll send a link to change your password to',
    resetConfirmCancel: 'Cancel',
    verifyTitle: 'Confirm your email',
    verifyIntro: 'Confirm this address to finish setting up your account.',
    verifyEmail: 'Confirm email',
    verifySignIn: 'Sign in to the account this email was sent to, then confirm your address here.',
    verificationPending: 'Check your inbox',
    verificationPendingHint:
      'Confirm your email to save progress to your account. Your guest history stays in this browser until then.',
    resendVerification: 'Resend confirmation email',
    emailVerified: 'Email confirmed',
    emailUnverified: 'Email not confirmed',
    profileTitle: 'Profile',
    saveChanges: 'Save changes',
    signOutOthers: 'Sign out other sessions',
    notVerifiedSettings: 'Confirm your email to edit your profile and manage sessions.',
    notices: {
      verificationSent: 'Confirmation email sent. Check your inbox.',
      resetRequested: 'If an account matches, a reset link is on its way. Check your inbox.',
      currentResetRequested: 'A reset link has been sent to your email. Check your inbox.',
      resetDone: 'Your password was changed. Sign in with your new password.',
      profileSaved: 'Profile saved.',
      sessionsRevoked: 'Other sessions have been signed out.',
    },
    securityErrors: {
      emailDelivery:
        'We couldn’t send the confirmation email. Your account is saved; please try sending it again.',
      passwordPolicy: 'Use at least 12 characters, including a number and a special character.',
      resetDelivery: 'We couldn’t send the reset link. Please try again.',
      displayNamePolicy: 'Use a display name with 3–25 characters.',
      invalidLink: 'This link is invalid or has expired. Request a new one.',
      wrongAccount: 'Sign in to the account this confirmation email was sent to.',
      update: 'Unable to complete this action. Please try again.',
    },
    credentials: 'Email, username or password is incorrect.',
  },
  es: {
    identifier: 'Correo electrónico o nombre de usuario',
    displayNameHelp: 'Usa de 3 a 25 caracteres. Así se mostrará tu nombre en Typica.',
    passwordHelp: 'Al menos 12 caracteres, incluidos un número y un carácter especial.',
    forgotPassword: '¿Olvidaste tu contraseña?',
    forgotTitle: 'Restablece tu contraseña',
    forgotIntro:
      'Introduce tu correo o nombre de usuario. Si la cuenta existe, te enviaremos un enlace.',
    sendReset: 'Enviar enlace',
    backToLogin: 'Volver al inicio de sesión',
    resetTitle: 'Elige una nueva contraseña',
    newPassword: 'Nueva contraseña',
    resetPassword: 'Guardar nueva contraseña',
    resetConfirmTitle: '¿Seguro que quieres restablecer tu contraseña?',
    resetConfirmIntro: 'Enviaremos un enlace para cambiar tu contraseña a',
    resetConfirmCancel: 'Cancelar',
    verifyTitle: 'Confirma tu correo',
    verifyIntro: 'Confirma esta dirección para terminar de crear tu cuenta.',
    verifyEmail: 'Confirmar correo',
    verifySignIn:
      'Inicia sesión en la cuenta a la que se envió este correo y confirma aquí tu dirección.',
    verificationPending: 'Revisa tu correo',
    verificationPendingHint:
      'Confirma tu correo para guardar el progreso en tu cuenta. Mientras tanto, tu historial de invitado permanece en este navegador.',
    resendVerification: 'Reenviar correo de confirmación',
    emailVerified: 'Correo confirmado',
    emailUnverified: 'Correo sin confirmar',
    profileTitle: 'Perfil',
    saveChanges: 'Guardar cambios',
    signOutOthers: 'Cerrar las demás sesiones',
    notVerifiedSettings: 'Confirma tu correo para editar el perfil y gestionar las sesiones.',
    notices: {
      verificationSent: 'Correo de confirmación enviado. Revisa tu bandeja de entrada.',
      resetRequested: 'Si hay una cuenta asociada, recibirás un enlace. Revisa tu correo.',
      currentResetRequested: 'Hemos enviado un enlace a tu correo. Revisa tu bandeja de entrada.',
      resetDone: 'Contraseña cambiada. Inicia sesión con la nueva contraseña.',
      profileSaved: 'Perfil guardado.',
      sessionsRevoked: 'Se han cerrado las demás sesiones.',
    },
    securityErrors: {
      emailDelivery:
        'No hemos podido enviar el correo de confirmación. Tu cuenta está guardada; vuelve a enviarlo.',
      passwordPolicy: 'Usa al menos 12 caracteres, incluidos un número y un carácter especial.',
      resetDelivery: 'No hemos podido enviar el enlace. Inténtalo de nuevo.',
      displayNamePolicy: 'Usa un nombre para mostrar de 3 a 25 caracteres.',
      invalidLink: 'El enlace no es válido o ha caducado. Solicita otro.',
      wrongAccount: 'Inicia sesión en la cuenta a la que se envió este correo de confirmación.',
      update: 'No se ha podido completar la acción. Inténtalo de nuevo.',
    },
    credentials: 'El correo, el nombre de usuario o la contraseña son incorrectos.',
  },
  pt: {
    identifier: 'E-mail ou nome de usuário',
    displayNameHelp: 'Use de 3 a 25 caracteres. É assim que seu nome aparece no Typica.',
    passwordHelp: 'Pelo menos 12 caracteres, incluindo um número e um caractere especial.',
    forgotPassword: 'Esqueceu a senha?',
    forgotTitle: 'Redefina sua senha',
    forgotIntro: 'Informe seu e-mail ou nome de usuário. Se a conta existir, enviaremos um link.',
    sendReset: 'Enviar link',
    backToLogin: 'Voltar para entrar',
    resetTitle: 'Escolha uma nova senha',
    newPassword: 'Nova senha',
    resetPassword: 'Salvar nova senha',
    resetConfirmTitle: 'Tem certeza de que deseja redefinir sua senha?',
    resetConfirmIntro: 'Enviaremos um link para alterar sua senha para',
    resetConfirmCancel: 'Cancelar',
    verifyTitle: 'Confirme seu e-mail',
    verifyIntro: 'Confirme este endereço para concluir a criação da sua conta.',
    verifyEmail: 'Confirmar e-mail',
    verifySignIn: 'Entre na conta que recebeu este e-mail e confirme seu endereço aqui.',
    verificationPending: 'Confira sua caixa de entrada',
    verificationPendingHint:
      'Confirme seu e-mail para salvar o progresso na sua conta. Até lá, seu histórico de visitante permanece neste navegador.',
    resendVerification: 'Reenviar e-mail de confirmação',
    emailVerified: 'E-mail confirmado',
    emailUnverified: 'E-mail não confirmado',
    profileTitle: 'Perfil',
    saveChanges: 'Salvar alterações',
    signOutOthers: 'Sair das outras sessões',
    notVerifiedSettings: 'Confirme seu e-mail para editar o perfil e gerenciar sessões.',
    notices: {
      verificationSent: 'E-mail de confirmação enviado. Confira sua caixa de entrada.',
      resetRequested:
        'Se houver uma conta correspondente, você receberá um link. Confira seu e-mail.',
      currentResetRequested: 'Um link foi enviado para seu e-mail. Confira sua caixa de entrada.',
      resetDone: 'Senha alterada. Entre com sua nova senha.',
      profileSaved: 'Perfil salvo.',
      sessionsRevoked: 'As outras sessões foram encerradas.',
    },
    securityErrors: {
      emailDelivery:
        'Não foi possível enviar o e-mail de confirmação. Sua conta foi salva; tente reenviar.',
      passwordPolicy: 'Use pelo menos 12 caracteres, incluindo um número e um caractere especial.',
      resetDelivery: 'Não foi possível enviar o link. Tente novamente.',
      displayNamePolicy: 'Use um nome de exibição com 3 a 25 caracteres.',
      invalidLink: 'Este link é inválido ou expirou. Solicite outro.',
      wrongAccount: 'Entre na conta que recebeu este e-mail de confirmação.',
      update: 'Não foi possível concluir esta ação. Tente novamente.',
    },
    credentials: 'E-mail, nome de usuário ou senha incorretos.',
  },
  'pt-PT': {
    identifier: 'E-mail ou nome de utilizador',
    displayNameHelp: 'Usa de 3 a 25 caracteres. É assim que o teu nome aparece no Typica.',
    passwordHelp: 'Pelo menos 12 caracteres, incluindo um número e um carácter especial.',
    forgotPassword: 'Esqueceste-te da palavra-passe?',
    forgotTitle: 'Repõe a tua palavra-passe',
    forgotIntro:
      'Introduz o teu e-mail ou nome de utilizador. Se a conta existir, enviaremos uma ligação.',
    sendReset: 'Enviar ligação',
    backToLogin: 'Voltar ao início de sessão',
    resetTitle: 'Escolhe uma nova palavra-passe',
    newPassword: 'Nova palavra-passe',
    resetPassword: 'Guardar nova palavra-passe',
    resetConfirmTitle: 'Tens a certeza de que queres repor a tua palavra-passe?',
    resetConfirmIntro: 'Enviaremos uma ligação para alterar a tua palavra-passe para',
    resetConfirmCancel: 'Cancelar',
    verifyTitle: 'Confirma o teu e-mail',
    verifyIntro: 'Confirma este endereço para concluir a criação da tua conta.',
    verifyEmail: 'Confirmar e-mail',
    verifySignIn: 'Inicia sessão na conta que recebeu este e-mail e confirma aqui o teu endereço.',
    verificationPending: 'Consulta a tua caixa de entrada',
    verificationPendingHint:
      'Confirma o teu e-mail para guardar o progresso na tua conta. Até lá, o teu histórico de visitante permanece neste navegador.',
    resendVerification: 'Reenviar e-mail de confirmação',
    emailVerified: 'E-mail confirmado',
    emailUnverified: 'E-mail por confirmar',
    profileTitle: 'Perfil',
    saveChanges: 'Guardar alterações',
    signOutOthers: 'Terminar as outras sessões',
    notVerifiedSettings: 'Confirma o teu e-mail para editar o perfil e gerir sessões.',
    notices: {
      verificationSent: 'E-mail de confirmação enviado. Consulta a tua caixa de entrada.',
      resetRequested:
        'Se existir uma conta correspondente, receberás uma ligação. Consulta o teu e-mail.',
      currentResetRequested:
        'Foi enviada uma ligação para o teu e-mail. Consulta a tua caixa de entrada.',
      resetDone: 'Palavra-passe alterada. Inicia sessão com a nova palavra-passe.',
      profileSaved: 'Perfil guardado.',
      sessionsRevoked: 'As outras sessões foram terminadas.',
    },
    securityErrors: {
      emailDelivery:
        'Não foi possível enviar o e-mail de confirmação. A tua conta foi guardada; tenta reenviar.',
      passwordPolicy: 'Usa pelo menos 12 caracteres, incluindo um número e um carácter especial.',
      resetDelivery: 'Não foi possível enviar a ligação. Tenta novamente.',
      displayNamePolicy: 'Usa um nome de apresentação com 3 a 25 caracteres.',
      invalidLink: 'Esta ligação é inválida ou expirou. Pede uma nova.',
      wrongAccount: 'Inicia sessão na conta que recebeu este e-mail de confirmação.',
      update: 'Não foi possível concluir esta ação. Tenta novamente.',
    },
    credentials: 'O e-mail, o nome de utilizador ou a palavra-passe estão incorretos.',
  },
  it: {
    identifier: 'Email o nome utente',
    displayNameHelp: 'Usa da 3 a 25 caratteri. Il tuo nome apparirà così in Typica.',
    passwordHelp: 'Almeno 12 caratteri, inclusi un numero e un carattere speciale.',
    forgotPassword: 'Password dimenticata?',
    forgotTitle: 'Reimposta la password',
    forgotIntro: 'Inserisci email o nome utente. Se l’account esiste, ti invieremo un link.',
    sendReset: 'Invia link',
    backToLogin: 'Torna all’accesso',
    resetTitle: 'Scegli una nuova password',
    newPassword: 'Nuova password',
    resetPassword: 'Salva nuova password',
    resetConfirmTitle: 'Vuoi davvero reimpostare la password?',
    resetConfirmIntro: 'Invieremo un link per cambiare la password a',
    resetConfirmCancel: 'Annulla',
    verifyTitle: 'Conferma la tua email',
    verifyIntro: 'Conferma questo indirizzo per completare la creazione dell’account.',
    verifyEmail: 'Conferma email',
    verifySignIn:
      'Accedi all’account che ha ricevuto questa email, poi conferma qui il tuo indirizzo.',
    verificationPending: 'Controlla la posta',
    verificationPendingHint:
      'Conferma l’email per salvare i progressi nel tuo account. Nel frattempo, la cronologia come ospite rimane in questo browser.',
    resendVerification: 'Invia di nuovo l’email di conferma',
    emailVerified: 'Email confermata',
    emailUnverified: 'Email non confermata',
    profileTitle: 'Profilo',
    saveChanges: 'Salva modifiche',
    signOutOthers: 'Disconnetti le altre sessioni',
    notVerifiedSettings: 'Conferma l’email per modificare il profilo e gestire le sessioni.',
    notices: {
      verificationSent: 'Email di conferma inviata. Controlla la posta.',
      resetRequested: 'Se esiste un account corrispondente, riceverai un link. Controlla la posta.',
      currentResetRequested: 'Abbiamo inviato un link alla tua email. Controlla la posta.',
      resetDone: 'Password modificata. Accedi con la nuova password.',
      profileSaved: 'Profilo salvato.',
      sessionsRevoked: 'Le altre sessioni sono state disconnesse.',
    },
    securityErrors: {
      emailDelivery:
        'Impossibile inviare l’email di conferma. Il tuo account è stato salvato; prova a inviarla di nuovo.',
      passwordPolicy: 'Usa almeno 12 caratteri, inclusi un numero e un carattere speciale.',
      resetDelivery: 'Impossibile inviare il link. Riprova.',
      displayNamePolicy: 'Usa un nome visualizzato da 3 a 25 caratteri.',
      invalidLink: 'Il link non è valido o è scaduto. Richiedine uno nuovo.',
      wrongAccount: 'Accedi all’account che ha ricevuto questa email di conferma.',
      update: 'Impossibile completare questa azione. Riprova.',
    },
    credentials: 'Email, nome utente o password non corretti.',
  },
  de: {
    identifier: 'E-Mail oder Benutzername',
    displayNameHelp: 'Verwende 3–25 Zeichen. So wird dein Name in Typica angezeigt.',
    passwordHelp: 'Mindestens 12 Zeichen, darunter eine Ziffer und ein Sonderzeichen.',
    forgotPassword: 'Passwort vergessen?',
    forgotTitle: 'Passwort zurücksetzen',
    forgotIntro:
      'Gib deine E-Mail oder deinen Benutzernamen ein. Falls das Konto existiert, senden wir dir einen Link.',
    sendReset: 'Link senden',
    backToLogin: 'Zurück zur Anmeldung',
    resetTitle: 'Neues Passwort wählen',
    newPassword: 'Neues Passwort',
    resetPassword: 'Neues Passwort speichern',
    resetConfirmTitle: 'Möchtest du dein Passwort wirklich zurücksetzen?',
    resetConfirmIntro: 'Wir senden einen Link zum Ändern deines Passworts an',
    resetConfirmCancel: 'Abbrechen',
    verifyTitle: 'E-Mail bestätigen',
    verifyIntro: 'Bestätige diese Adresse, um dein Konto fertig einzurichten.',
    verifyEmail: 'E-Mail bestätigen',
    verifySignIn:
      'Melde dich bei dem Konto an, an das diese E-Mail gesendet wurde, und bestätige hier deine Adresse.',
    verificationPending: 'Prüfe dein Postfach',
    verificationPendingHint:
      'Bestätige deine E-Mail, um Fortschritte im Konto zu speichern. Bis dahin bleibt dein Gastverlauf in diesem Browser.',
    resendVerification: 'Bestätigungsmail erneut senden',
    emailVerified: 'E-Mail bestätigt',
    emailUnverified: 'E-Mail nicht bestätigt',
    profileTitle: 'Profil',
    saveChanges: 'Änderungen speichern',
    signOutOthers: 'Andere Sitzungen abmelden',
    notVerifiedSettings:
      'Bestätige deine E-Mail, um dein Profil zu bearbeiten und Sitzungen zu verwalten.',
    notices: {
      verificationSent: 'Bestätigungsmail gesendet. Prüfe dein Postfach.',
      resetRequested:
        'Falls ein passendes Konto existiert, erhältst du einen Link. Prüfe dein Postfach.',
      currentResetRequested: 'Ein Link wurde an deine E-Mail gesendet. Prüfe dein Postfach.',
      resetDone: 'Dein Passwort wurde geändert. Melde dich mit dem neuen Passwort an.',
      profileSaved: 'Profil gespeichert.',
      sessionsRevoked: 'Andere Sitzungen wurden abgemeldet.',
    },
    securityErrors: {
      emailDelivery:
        'Die Bestätigungsmail konnte nicht gesendet werden. Dein Konto wurde gespeichert; versuche es erneut.',
      passwordPolicy: 'Verwende mindestens 12 Zeichen, darunter eine Ziffer und ein Sonderzeichen.',
      resetDelivery: 'Der Link konnte nicht gesendet werden. Bitte versuche es erneut.',
      displayNamePolicy: 'Verwende einen Anzeigenamen mit 3–25 Zeichen.',
      invalidLink: 'Dieser Link ist ungültig oder abgelaufen. Fordere einen neuen an.',
      wrongAccount: 'Melde dich bei dem Konto an, an das diese Bestätigungsmail gesendet wurde.',
      update: 'Die Aktion konnte nicht abgeschlossen werden. Bitte versuche es erneut.',
    },
    credentials: 'E-Mail, Benutzername oder Passwort ist falsch.',
  },
  fr: {
    identifier: 'E-mail ou nom d’utilisateur',
    displayNameHelp: 'Utilisez de 3 à 25 caractères. Votre nom apparaîtra ainsi dans Typica.',
    passwordHelp: 'Au moins 12 caractères, dont un chiffre et un caractère spécial.',
    forgotPassword: 'Mot de passe oublié ?',
    forgotTitle: 'Réinitialiser le mot de passe',
    forgotIntro:
      'Saisissez votre e-mail ou nom d’utilisateur. Si le compte existe, nous vous enverrons un lien.',
    sendReset: 'Envoyer le lien',
    backToLogin: 'Retour à la connexion',
    resetTitle: 'Choisir un nouveau mot de passe',
    newPassword: 'Nouveau mot de passe',
    resetPassword: 'Enregistrer le mot de passe',
    resetConfirmTitle: 'Voulez-vous vraiment réinitialiser votre mot de passe ?',
    resetConfirmIntro: 'Nous enverrons un lien pour changer votre mot de passe à',
    resetConfirmCancel: 'Annuler',
    verifyTitle: 'Confirmez votre e-mail',
    verifyIntro: 'Confirmez cette adresse pour terminer la création de votre compte.',
    verifyEmail: 'Confirmer l’e-mail',
    verifySignIn:
      'Connectez-vous au compte qui a reçu cet e-mail, puis confirmez votre adresse ici.',
    verificationPending: 'Consultez votre boîte de réception',
    verificationPendingHint:
      'Confirmez votre e-mail pour enregistrer vos progrès dans votre compte. Votre historique d’invité reste dans ce navigateur en attendant.',
    resendVerification: 'Renvoyer l’e-mail de confirmation',
    emailVerified: 'E-mail confirmé',
    emailUnverified: 'E-mail non confirmé',
    profileTitle: 'Profil',
    saveChanges: 'Enregistrer les modifications',
    signOutOthers: 'Déconnecter les autres sessions',
    notVerifiedSettings: 'Confirmez votre e-mail pour modifier votre profil et gérer les sessions.',
    notices: {
      verificationSent: 'E-mail de confirmation envoyé. Consultez votre boîte de réception.',
      resetRequested:
        'Si un compte correspond, vous recevrez un lien. Consultez votre boîte de réception.',
      currentResetRequested:
        'Un lien a été envoyé à votre adresse e-mail. Consultez votre boîte de réception.',
      resetDone: 'Mot de passe modifié. Connectez-vous avec votre nouveau mot de passe.',
      profileSaved: 'Profil enregistré.',
      sessionsRevoked: 'Les autres sessions ont été déconnectées.',
    },
    securityErrors: {
      emailDelivery:
        'Impossible d’envoyer l’e-mail de confirmation. Votre compte est enregistré ; essayez de le renvoyer.',
      passwordPolicy: 'Utilisez au moins 12 caractères, dont un chiffre et un caractère spécial.',
      resetDelivery: 'Impossible d’envoyer le lien. Veuillez réessayer.',
      displayNamePolicy: 'Utilisez un nom affiché de 3 à 25 caractères.',
      invalidLink: 'Ce lien est invalide ou a expiré. Demandez-en un nouveau.',
      wrongAccount: 'Connectez-vous au compte qui a reçu cet e-mail de confirmation.',
      update: 'Impossible de terminer cette action. Veuillez réessayer.',
    },
    credentials: 'L’e-mail, le nom d’utilisateur ou le mot de passe est incorrect.',
  },
  ru: {
    identifier: 'Почта или имя пользователя',
    displayNameHelp: 'От 3 до 25 символов. Так ваше имя будет выглядеть в Typica.',
    passwordHelp: 'Не менее 12 символов, включая цифру и специальный символ.',
    forgotPassword: 'Забыли пароль?',
    forgotTitle: 'Восстановление пароля',
    forgotIntro:
      'Укажите почту или имя пользователя. Если аккаунт существует, мы отправим ссылку для восстановления.',
    sendReset: 'Отправить ссылку',
    backToLogin: 'Вернуться ко входу',
    resetTitle: 'Придумайте новый пароль',
    newPassword: 'Новый пароль',
    resetPassword: 'Сохранить новый пароль',
    resetConfirmTitle: 'Вы уверены, что хотите сбросить пароль?',
    resetConfirmIntro: 'Мы отправим ссылку для смены пароля на адрес',
    resetConfirmCancel: 'Отмена',
    verifyTitle: 'Подтвердите почту',
    verifyIntro: 'Подтвердите этот адрес, чтобы завершить создание аккаунта.',
    verifyEmail: 'Подтвердить почту',
    verifySignIn: 'Войдите в аккаунт, на который отправлено это письмо, и подтвердите адрес здесь.',
    verificationPending: 'Проверьте почту',
    verificationPendingHint:
      'Подтвердите почту, чтобы сохранять прогресс в аккаунте. До этого гостевая история останется в этом браузере.',
    resendVerification: 'Отправить письмо повторно',
    emailVerified: 'Почта подтверждена',
    emailUnverified: 'Почта не подтверждена',
    profileTitle: 'Профиль',
    saveChanges: 'Сохранить изменения',
    signOutOthers: 'Выйти из других сеансов',
    notVerifiedSettings: 'Подтвердите почту, чтобы редактировать профиль и управлять сеансами.',
    notices: {
      verificationSent: 'Письмо с подтверждением отправлено. Проверьте почту.',
      resetRequested: 'Если аккаунт найден, ссылка для восстановления придёт на почту.',
      currentResetRequested:
        'Ссылка для смены пароля отправлена на вашу почту. Проверьте входящие.',
      resetDone: 'Пароль изменён. Войдите с новым паролем.',
      profileSaved: 'Профиль сохранён.',
      sessionsRevoked: 'Другие сеансы завершены.',
    },
    securityErrors: {
      emailDelivery:
        'Не удалось отправить письмо с подтверждением. Аккаунт сохранён; попробуйте отправить письмо ещё раз.',
      passwordPolicy: 'Используйте не менее 12 символов, включая цифру и специальный символ.',
      resetDelivery: 'Не удалось отправить ссылку для смены пароля. Попробуйте ещё раз.',
      displayNamePolicy: 'Используйте отображаемое имя длиной от 3 до 25 символов.',
      invalidLink: 'Ссылка недействительна или устарела. Запросите новую.',
      wrongAccount: 'Войдите в аккаунт, на который отправлено письмо с подтверждением.',
      update: 'Не удалось выполнить действие. Попробуйте ещё раз.',
    },
    credentials: 'Неверная почта, имя пользователя или пароль.',
  },
};
