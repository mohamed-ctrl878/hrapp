import nodemailer, { type SendMailOptions } from 'nodemailer';
import { config } from '../config.js';
import { AppError, conflict } from './errors.js';
import { logger } from './logger.js';

const sender = () => config.SMTP_FROM || config.SMTP_USER;

export const assertMailReady = () => {
  if (!config.SMTP_HOST || !sender()) throw conflict('MAIL_NOT_CONFIGURED', 'Email is not set up. Add a mail server to the server configuration.');
};

/** Hands one message to the mail server. Recipients do not see each other. */
export const sendMail = async ({ to, ...message }: { to: string[]; subject: string; text: string; attachments: SendMailOptions['attachments'] }) => {
  assertMailReady();
  const transport = nodemailer.createTransport({
    host: config.SMTP_HOST, port: config.SMTP_PORT, secure: config.SMTP_PORT === 465,
    // A password never travels over an unencrypted connection.
    ...(config.SMTP_USER && { auth: { user: config.SMTP_USER, pass: config.SMTP_PASSWORD }, requireTLS: true }),
    connectionTimeout: 15_000, greetingTimeout: 15_000, socketTimeout: 30_000,
  });
  let rejected: string[];
  try {
    const info = await transport.sendMail({ ...message, from: sender(), ...(to.length === 1 ? { to } : { bcc: to }) });
    rejected = info.rejected.map(String);
  } catch (err) {
    logger.error({ err }, 'Mail failed');
    if ((err as { code?: string }).code === 'EAUTH') throw new AppError(502, 'MAIL_AUTH', 'The mail server refused the user name or password');
    throw new AppError(502, 'MAIL_FAILED', 'The mail server could not send the message');
  } finally {
    transport.close();
  }
  if (rejected.length) throw new AppError(502, 'MAIL_REJECTED', `The mail server refused: ${rejected.join(', ')}`, rejected);
};
