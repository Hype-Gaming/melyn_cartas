// A Velvet não expõe configuração de captcha.
export default defineEventHandler(() => ({
  enableCaptcha: false,
  enableCaptchaLogin: false,
  captchaServices: [],
  turnstileSiteKey: '',
  captchaStyle: 'dark'
}))
