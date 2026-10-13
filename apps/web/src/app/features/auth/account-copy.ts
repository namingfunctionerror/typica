import type { Language } from '../../i18n/languages';
import { SECURITY_COPY, type AccountSecurityCopy } from './account-security-copy';

type BaseErrorKey =
  | 'connection'
  | 'rateLimit'
  | 'credentials'
  | 'accountConflict'
  | 'signIn'
  | 'syncing'
  | 'callback'
  | 'signOut';

interface AccountBaseCopy {
  account: string;
  greeting: string;
  savedHistory: string;
  continuePractice: string;
  signOut: string;
  eyebrow: string;
  loginTitle: string;
  registerTitle: string;
  intro: string;
  accountOptions: string;
  signIn: string;
  createAccount: string;
  name: string;
  email: string;
  password: string;
  passwordHelp: string;
  waiting: string;
  providers: string;
  guest: string;
  guestNote: string;
  errors: Record<BaseErrorKey, string>;
}

export type AccountErrorKey = BaseErrorKey | keyof AccountSecurityCopy['securityErrors'];
export type AccountNoticeKey = keyof AccountSecurityCopy['notices'];
export type AccountCopy = AccountBaseCopy &
  AccountSecurityCopy & { errors: Record<AccountErrorKey, string> };

const COPY: Record<Language, AccountBaseCopy> = {
  en: {
    account: 'Your account',
    greeting: 'Hello,',
    savedHistory: 'Your practice and typing test history is saved to your account.',
    continuePractice: 'Continue practicing',
    signOut: 'Sign out',
    eyebrow: 'A little practice, every day',
    loginTitle: 'Welcome back',
    registerTitle: 'Make yourself at home',
    intro: 'Save your progress across devices. Your guest history comes with you.',
    accountOptions: 'Account options',
    signIn: 'Sign in',
    createAccount: 'Create account',
    name: 'Display name',
    email: 'Email',
    password: 'Password',
    passwordHelp: 'Use at least 12 characters.',
    waiting: 'One moment…',
    providers: 'or continue with',
    guest: 'Continue as a guest',
    guestNote: 'Guest history stays available in this browser for 30 days after your last session.',
    errors: {
      connection: 'Connection unavailable. Please try again.',
      rateLimit: 'Too many attempts. Please try again in 15 minutes.',
      credentials: 'Email or password is incorrect.',
      accountConflict: 'Unable to create this account. Try signing in with your existing method.',
      signIn: 'Unable to sign in. Please try again.',
      syncing: 'Your recent practice is still syncing. Connect to the internet and try again.',
      callback:
        'Sign-in could not be completed. Please try again, or use the method you used to create your account.',
      signOut: 'Unable to sign out. Please check your connection and try again.',
    },
  },
  es: {
    account: 'Tu cuenta',
    greeting: 'Hola,',
    savedHistory: 'Tu historial de práctica y de pruebas de mecanografía se guarda en tu cuenta.',
    continuePractice: 'Seguir practicando',
    signOut: 'Cerrar sesión',
    eyebrow: 'Un poco de práctica cada día',
    loginTitle: 'Te damos la bienvenida de nuevo',
    registerTitle: 'Siéntete como en casa',
    intro:
      'Guarda tu progreso y accede desde cualquier dispositivo. Tu historial de invitado también se conserva.',
    accountOptions: 'Opciones de la cuenta',
    signIn: 'Iniciar sesión',
    createAccount: 'Crear cuenta',
    name: 'Nombre para mostrar',
    email: 'Correo electrónico',
    password: 'Contraseña',
    passwordHelp: 'Usa al menos 12 caracteres.',
    waiting: 'Un momento…',
    providers: 'o continúa con',
    guest: 'Continuar como invitado',
    guestNote:
      'El historial de invitado sigue disponible en este navegador durante 30 días después de tu última sesión.',
    errors: {
      connection: 'No hay conexión. Inténtalo de nuevo.',
      rateLimit: 'Demasiados intentos. Vuelve a intentarlo dentro de 15 minutos.',
      credentials: 'El correo electrónico o la contraseña son incorrectos.',
      accountConflict:
        'No se ha podido crear la cuenta. Intenta iniciar sesión con el método que ya utilizas.',
      signIn: 'No se ha podido iniciar sesión. Inténtalo de nuevo.',
      syncing:
        'Tu práctica reciente aún se está sincronizando. Conéctate a internet e inténtalo de nuevo.',
      callback:
        'No se ha podido completar el inicio de sesión. Inténtalo de nuevo o usa el método con el que creaste tu cuenta.',
      signOut: 'No se ha podido cerrar sesión. Comprueba tu conexión e inténtalo de nuevo.',
    },
  },
  pt: {
    account: 'Sua conta',
    greeting: 'Olá,',
    savedHistory: 'Seu histórico de prática e de testes de digitação fica salvo na sua conta.',
    continuePractice: 'Continuar praticando',
    signOut: 'Sair',
    eyebrow: 'Um pouco de prática todos os dias',
    loginTitle: 'Que bom ter você de volta',
    registerTitle: 'Sinta-se em casa',
    intro:
      'Salve seu progresso e acesse de qualquer dispositivo. Seu histórico de visitante vai com você.',
    accountOptions: 'Opções da conta',
    signIn: 'Entrar',
    createAccount: 'Criar conta',
    name: 'Nome de exibição',
    email: 'E-mail',
    password: 'Senha',
    passwordHelp: 'Use pelo menos 12 caracteres.',
    waiting: 'Um momento…',
    providers: 'ou continue com',
    guest: 'Continuar como visitante',
    guestNote:
      'O histórico de visitante fica disponível neste navegador por 30 dias após sua última sessão.',
    errors: {
      connection: 'Sem conexão. Tente novamente.',
      rateLimit: 'Muitas tentativas. Tente novamente em 15 minutos.',
      credentials: 'E-mail ou senha incorretos.',
      accountConflict: 'Não foi possível criar a conta. Tente entrar com o método que você já usa.',
      signIn: 'Não foi possível entrar. Tente novamente.',
      syncing:
        'Sua prática recente ainda está sendo sincronizada. Conecte-se à internet e tente novamente.',
      callback:
        'Não foi possível concluir o login. Tente novamente ou use o método com que criou sua conta.',
      signOut: 'Não foi possível sair. Verifique sua conexão e tente novamente.',
    },
  },
  'pt-PT': {
    account: 'A tua conta',
    greeting: 'Olá,',
    savedHistory: 'O teu histórico de prática e de testes de escrita fica guardado na tua conta.',
    continuePractice: 'Continuar a praticar',
    signOut: 'Terminar sessão',
    eyebrow: 'Um pouco de prática todos os dias',
    loginTitle: 'É bom ter-te de volta',
    registerTitle: 'Sente-te em casa',
    intro:
      'Guarda o teu progresso e acede a partir de qualquer dispositivo. O teu histórico de visitante vem contigo.',
    accountOptions: 'Opções da conta',
    signIn: 'Iniciar sessão',
    createAccount: 'Criar conta',
    name: 'Nome de apresentação',
    email: 'E-mail',
    password: 'Palavra-passe',
    passwordHelp: 'Usa pelo menos 12 caracteres.',
    waiting: 'Um momento…',
    providers: 'ou continua com',
    guest: 'Continuar como visitante',
    guestNote:
      'O histórico de visitante fica disponível neste navegador durante 30 dias após a tua última sessão.',
    errors: {
      connection: 'Sem ligação. Tenta novamente.',
      rateLimit: 'Demasiadas tentativas. Tenta novamente dentro de 15 minutos.',
      credentials: 'O e-mail ou a palavra-passe estão incorretos.',
      accountConflict:
        'Não foi possível criar a conta. Tenta iniciar sessão com o método que já utilizas.',
      signIn: 'Não foi possível iniciar sessão. Tenta novamente.',
      syncing:
        'A tua prática recente ainda está a ser sincronizada. Liga-te à internet e tenta novamente.',
      callback:
        'Não foi possível concluir o início de sessão. Tenta novamente ou usa o método com que criaste a tua conta.',
      signOut: 'Não foi possível terminar sessão. Verifica a tua ligação e tenta novamente.',
    },
  },
  it: {
    account: 'Il tuo account',
    greeting: 'Ciao,',
    savedHistory:
      'La cronologia degli esercizi e dei test di digitazione viene salvata nel tuo account.',
    continuePractice: 'Continua a esercitarti',
    signOut: 'Esci',
    eyebrow: 'Un po’ di pratica, ogni giorno',
    loginTitle: 'Bentornato',
    registerTitle: 'Fai come se fossi a casa',
    intro:
      'Salva i tuoi progressi e accedi da qualsiasi dispositivo. Anche la cronologia come ospite viene conservata.',
    accountOptions: 'Opzioni dell’account',
    signIn: 'Accedi',
    createAccount: 'Crea account',
    name: 'Nome visualizzato',
    email: 'Email',
    password: 'Password',
    passwordHelp: 'Usa almeno 12 caratteri.',
    waiting: 'Un momento…',
    providers: 'oppure continua con',
    guest: 'Continua come ospite',
    guestNote:
      'La cronologia come ospite resta disponibile in questo browser per 30 giorni dopo l’ultima sessione.',
    errors: {
      connection: 'Connessione non disponibile. Riprova.',
      rateLimit: 'Troppi tentativi. Riprova tra 15 minuti.',
      credentials: 'Email o password non corretta.',
      accountConflict: 'Impossibile creare l’account. Prova ad accedere con il metodo che usi già.',
      signIn: 'Impossibile accedere. Riprova.',
      syncing:
        'La tua pratica recente è ancora in fase di sincronizzazione. Collegati a internet e riprova.',
      callback:
        'Impossibile completare l’accesso. Riprova oppure usa il metodo con cui hai creato l’account.',
      signOut: 'Impossibile uscire. Controlla la connessione e riprova.',
    },
  },
  de: {
    account: 'Dein Konto',
    greeting: 'Hallo,',
    savedHistory: 'Dein Verlauf für Übungen und Tipptests wird in deinem Konto gespeichert.',
    continuePractice: 'Weiterüben',
    signOut: 'Abmelden',
    eyebrow: 'Jeden Tag ein wenig üben',
    loginTitle: 'Willkommen zurück',
    registerTitle: 'Fühl dich wie zu Hause',
    intro:
      'Speichere deinen Fortschritt und greife von jedem Gerät darauf zu. Dein Gastverlauf bleibt erhalten.',
    accountOptions: 'Kontooptionen',
    signIn: 'Anmelden',
    createAccount: 'Konto erstellen',
    name: 'Anzeigename',
    email: 'E-Mail',
    password: 'Passwort',
    passwordHelp: 'Verwende mindestens 12 Zeichen.',
    waiting: 'Einen Moment…',
    providers: 'oder weiter mit',
    guest: 'Als Gast fortfahren',
    guestNote:
      'Dein Gastverlauf bleibt in diesem Browser 30 Tage nach deiner letzten Sitzung verfügbar.',
    errors: {
      connection: 'Keine Verbindung verfügbar. Bitte versuche es erneut.',
      rateLimit: 'Zu viele Versuche. Bitte versuche es in 15 Minuten erneut.',
      credentials: 'E-Mail-Adresse oder Passwort ist falsch.',
      accountConflict:
        'Das Konto konnte nicht erstellt werden. Versuche, dich mit deiner bisherigen Methode anzumelden.',
      signIn: 'Die Anmeldung ist fehlgeschlagen. Bitte versuche es erneut.',
      syncing:
        'Deine letzten Übungen werden noch synchronisiert. Stelle eine Internetverbindung her und versuche es erneut.',
      callback:
        'Die Anmeldung konnte nicht abgeschlossen werden. Versuche es erneut oder nutze die Methode, mit der du dein Konto erstellt hast.',
      signOut: 'Die Abmeldung ist fehlgeschlagen. Prüfe deine Verbindung und versuche es erneut.',
    },
  },
  fr: {
    account: 'Votre compte',
    greeting: 'Bonjour,',
    savedHistory:
      'Votre historique d’entraînement et de tests de frappe est enregistré dans votre compte.',
    continuePractice: 'Continuer à s’entraîner',
    signOut: 'Se déconnecter',
    eyebrow: 'Un peu de pratique chaque jour',
    loginTitle: 'Ravi de vous revoir',
    registerTitle: 'Faites comme chez vous',
    intro:
      'Enregistrez vos progrès et retrouvez-les sur tous vos appareils. Votre historique d’invité est conservé.',
    accountOptions: 'Options du compte',
    signIn: 'Se connecter',
    createAccount: 'Créer un compte',
    name: 'Nom affiché',
    email: 'Adresse e-mail',
    password: 'Mot de passe',
    passwordHelp: 'Utilisez au moins 12 caractères.',
    waiting: 'Un instant…',
    providers: 'ou continuer avec',
    guest: 'Continuer en tant qu’invité',
    guestNote:
      'L’historique d’invité reste disponible dans ce navigateur pendant 30 jours après votre dernière session.',
    errors: {
      connection: 'Connexion indisponible. Veuillez réessayer.',
      rateLimit: 'Trop de tentatives. Veuillez réessayer dans 15 minutes.',
      credentials: 'L’adresse e-mail ou le mot de passe est incorrect.',
      accountConflict:
        'Impossible de créer ce compte. Essayez de vous connecter avec votre méthode habituelle.',
      signIn: 'Impossible de vous connecter. Veuillez réessayer.',
      syncing:
        'Votre entraînement récent est encore en cours de synchronisation. Connectez-vous à internet et réessayez.',
      callback:
        'La connexion n’a pas pu aboutir. Réessayez ou utilisez la méthode avec laquelle vous avez créé votre compte.',
      signOut: 'Impossible de vous déconnecter. Vérifiez votre connexion et réessayez.',
    },
  },
  ru: {
    account: 'Ваш аккаунт',
    greeting: 'Здравствуйте,',
    savedHistory: 'История практики и тестов печати сохраняется в вашем аккаунте.',
    continuePractice: 'Продолжить практику',
    signOut: 'Выйти',
    eyebrow: 'Немного практики каждый день',
    loginTitle: 'С возвращением',
    registerTitle: 'Располагайтесь как дома',
    intro:
      'Сохраняйте прогресс и продолжайте с любого устройства. Гостевая история тоже сохранится.',
    accountOptions: 'Вход и регистрация',
    signIn: 'Войти',
    createAccount: 'Создать аккаунт',
    name: 'Отображаемое имя',
    email: 'Электронная почта',
    password: 'Пароль',
    passwordHelp: 'Используйте не менее 12 символов.',
    waiting: 'Одну секунду…',
    providers: 'или продолжите через',
    guest: 'Продолжить как гость',
    guestNote:
      'Гостевая история доступна в этом браузере в течение 30 дней после последней сессии.',
    errors: {
      connection: 'Нет соединения. Попробуйте ещё раз.',
      rateLimit: 'Слишком много попыток. Попробуйте снова через 15 минут.',
      credentials: 'Неверная почта или пароль.',
      accountConflict: 'Не удалось создать аккаунт. Попробуйте войти привычным способом.',
      signIn: 'Не удалось войти. Попробуйте ещё раз.',
      syncing:
        'Недавняя практика ещё синхронизируется. Подключитесь к интернету и попробуйте снова.',
      callback:
        'Не удалось завершить вход. Попробуйте ещё раз или используйте способ, которым вы создали аккаунт.',
      signOut: 'Не удалось выйти. Проверьте соединение и попробуйте ещё раз.',
    },
  },
};

export function accountCopy(language: Language): AccountCopy {
  const security = SECURITY_COPY[language];
  return {
    ...COPY[language],
    ...security,
    errors: {
      ...COPY[language].errors,
      ...security.securityErrors,
      credentials: security.credentials,
    },
  };
}
