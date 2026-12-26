export function getSignupErrorMessage(error: { message?: string; code?: string }) {
  const message = (error.message || '').toLowerCase();
  if (message.includes('error sending confirmation') || message.includes('error sending email')) {
    return 'No pudimos enviar el correo de verificación. Intenta nuevamente en unos minutos. También puedes continuar con Google.';
  }
  if (error.code === 'over_email_send_rate_limit' || error.code === 'over_request_rate_limit' || message.includes('rate limit')) {
    return 'Espera unos minutos antes de solicitar otro correo de verificación.';
  }
  if (error.code === 'user_already_exists' || message.includes('already registered') || message.includes('already been registered')) {
    return 'Este correo ya está registrado. Inicia sesión o recupera tu contraseña.';
  }
  if (error.code === 'weak_password' || /pwned|breach|compromised|vulnerable/.test(message)) {
    return 'Elige una contraseña más segura para continuar.';
  }
  return 'No se pudo completar la solicitud. Intenta nuevamente.';
}
