import nodemailer, { type Transporter } from 'nodemailer';
import { env, isTest } from '../config/env.js';

export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html?: string;
  replyTo?: string;
}

let transporter: Transporter | null = null;

function getTransporter(): Transporter {
  if (transporter) return transporter;
  if (env.EMAIL_TRANSPORT === 'smtp') {
    transporter = nodemailer.createTransport({
      host: env.SMTP_HOST,
      port: env.SMTP_PORT ?? 587,
      secure: env.SMTP_SECURE,
      auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
    });
  } else {
    // Development: render the message as JSON and log it instead of sending.
    transporter = nodemailer.createTransport({ jsonTransport: true });
  }
  return transporter;
}

/** In-memory log of messages, used by tests and the console transport. */
export const sentMail: MailMessage[] = [];

export async function sendMail(msg: MailMessage): Promise<void> {
  const info = await getTransporter().sendMail({ from: env.EMAIL_FROM, ...msg });
  if (env.EMAIL_TRANSPORT === 'console') {
    sentMail.push(msg);
    if (!isTest) {
      console.log(`[email] to=${msg.to} subject="${msg.subject}"\n${msg.text}\n`);
    }
  } else if (info?.messageId) {
    console.log(`[email] sent ${info.messageId} to=${msg.to}`);
  }
}
