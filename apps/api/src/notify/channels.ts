// Delivery channels. Email = SMTP (Mailpit in dev). SMS needs a provider account; until one is chosen,
// SMS_DRIVER=dev delivers each "SMS" to the dev mailbox so the whole flow can be seen end to end.
import { createTransport, type Transporter } from "nodemailer"

let mailer: Transporter | undefined
const smtp = () => (mailer ??= createTransport(process.env.SMTP_URL ?? "smtp://localhost:1026"))
const from = () => process.env.NOTIFY_FROM ?? "iSchool <no-reply@ischool.local>"

export type Message = { channel: string; address: string; subject: string | null; body: string; locale: string }

export async function deliver(m: Message) {
  if (m.channel === "email") {
    await smtp().sendMail({ from: from(), to: m.address, subject: m.subject ?? "iSchool", text: m.body, headers: { "Content-Language": m.locale } })
    return
  }
  if (m.channel === "sms") {
    // ponytail: provider adapters (Cequens / Victory Link / Twilio / WhatsApp Cloud) plug in here once one is chosen.
    if (process.env.SMS_DRIVER !== "dev") throw new Error("SMS provider not configured (set SMS_DRIVER)")
    const digits = m.address.replace(/\D/g, "")
    await smtp().sendMail({ from: from(), to: `sms+${digits}@sms.dev.local`, subject: `[SMS] ${m.address}`, text: m.body })
    return
  }
  throw new Error(`Unknown channel ${m.channel}`)
}
