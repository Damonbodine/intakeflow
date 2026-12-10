// Emails to applicants, in their language. Templates name only a reference
// number and a general status: never a program, income, health, housing or
// any other private detail, because email is not a private channel.

import { MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import { enqueueEmail, EmailKind, Lang, renderEmail, siteUrl } from "./email";

type Copy = {
  subject: string;
  preheader: string;
  heading: string;
  intro: string;
  cta?: string;
  outro: string;
};

const REFERENCE_LABEL: Record<Lang, string> = { en: "Reference number", es: "Número de referencia" };

const COPY: Record<EmailKind, Record<Lang, Copy>> = {
  ResumeLink: {
    en: {
      subject: "Your link to finish your application",
      preheader: "Come back any time in the next 30 days.",
      heading: "Finish your application",
      intro: "You started an application with us. Use the button below to come back and finish it. The link works for 30 days.",
      cta: "Finish my application",
      outro: "Keep this link private. Anyone who has it can see your answers. If you did not start an application, you can ignore this email.",
    },
    es: {
      subject: "Su enlace para terminar su solicitud",
      preheader: "Puede regresar en cualquier momento durante los próximos 30 días.",
      heading: "Termine su solicitud",
      intro: "Usted empezó una solicitud con nosotros. Use el botón de abajo para regresar y terminarla. El enlace funciona por 30 días.",
      cta: "Terminar mi solicitud",
      outro: "No comparta este enlace. Cualquier persona que lo tenga puede ver sus respuestas. Si usted no empezó una solicitud, puede ignorar este correo.",
    },
  },
  ApplicationReceived: {
    en: {
      subject: "We received your application",
      preheader: "Save your reference number.",
      heading: "We received your application",
      intro: "Thank you for applying. A staff member will review your application and contact you. Please save your reference number.",
      outro: "If you did not apply, you can ignore this email.",
    },
    es: {
      subject: "Recibimos su solicitud",
      preheader: "Guarde su número de referencia.",
      heading: "Recibimos su solicitud",
      intro: "Gracias por presentar su solicitud. Una persona de nuestro equipo la revisará y se comunicará con usted. Por favor guarde su número de referencia.",
      outro: "Si usted no presentó una solicitud, puede ignorar este correo.",
    },
  },
  NeedsMoreInfo: {
    en: {
      subject: "We need a little more information",
      preheader: "Please add a document or call us.",
      heading: "We need a little more information",
      intro: "To keep working on your application, we need a little more from you. Use the button below to add documents, or call us. The link works for 30 days.",
      cta: "Add documents",
      outro: "Keep this link private. Anyone who has it can add files to your application.",
    },
    es: {
      subject: "Necesitamos un poco más de información",
      preheader: "Por favor agregue un documento o llámenos.",
      heading: "Necesitamos un poco más de información",
      intro: "Para seguir con su solicitud, necesitamos un poco más de información. Use el botón de abajo para agregar documentos, o llámenos. El enlace funciona por 30 días.",
      cta: "Agregar documentos",
      outro: "No comparta este enlace. Cualquier persona que lo tenga puede agregar archivos a su solicitud.",
    },
  },
  Approved: {
    en: {
      subject: "Good news about your application",
      preheader: "Your application was approved.",
      heading: "Your application was approved",
      intro: "Good news: your application was approved. A staff member will contact you about next steps.",
      outro: "Questions? Contact us and give your reference number.",
    },
    es: {
      subject: "Buenas noticias sobre su solicitud",
      preheader: "Su solicitud fue aprobada.",
      heading: "Su solicitud fue aprobada",
      intro: "Buenas noticias: su solicitud fue aprobada. Una persona de nuestro equipo se comunicará con usted sobre los próximos pasos.",
      outro: "¿Tiene preguntas? Comuníquese con nosotros y díganos su número de referencia.",
    },
  },
  Waitlisted: {
    en: {
      subject: "An update on your application",
      preheader: "You are on the waitlist.",
      heading: "You are on the waitlist",
      intro: "There is no open spot right now, so we added you to the waitlist. We will contact you when a spot opens.",
      outro: "Questions? Contact us and give your reference number.",
    },
    es: {
      subject: "Novedades sobre su solicitud",
      preheader: "Usted está en la lista de espera.",
      heading: "Usted está en la lista de espera",
      intro: "En este momento no hay lugares disponibles, así que agregamos su nombre a la lista de espera. Nos comunicaremos con usted cuando se abra un lugar.",
      outro: "¿Tiene preguntas? Comuníquese con nosotros y díganos su número de referencia.",
    },
  },
  Declined: {
    en: {
      subject: "An update on your application",
      preheader: "We can't offer a spot right now.",
      heading: "An update on your application",
      intro: "We are sorry, but we can't offer you a spot right now. You can contact us to ask why, to get help finding other services, or to apply again later.",
      outro: "Questions? Contact us and give your reference number.",
    },
    es: {
      subject: "Novedades sobre su solicitud",
      preheader: "En este momento no podemos ofrecerle un lugar.",
      heading: "Novedades sobre su solicitud",
      intro: "Lo sentimos, pero en este momento no podemos ofrecerle un lugar. Puede comunicarse con nosotros para preguntar por qué, para recibir ayuda a encontrar otros servicios o para volver a presentar su solicitud más adelante.",
      outro: "¿Tiene preguntas? Comuníquese con nosotros y díganos su número de referencia.",
    },
  },
};

export function resumeUrl(token: string): string {
  return `${siteUrl()}/apply/resume/${token}`;
}

export async function queueApplicantEmail(
  ctx: MutationCtx,
  message: {
    kind: EmailKind;
    to: string;
    language: Lang;
    referenceNumber?: string;
    /** Only for ResumeLink and NeedsMoreInfo. */
    link?: string;
    applicationId?: Id<"applications">;
    clientId?: Id<"clients">;
  }
): Promise<Id<"outbox">> {
  const lang = message.language;
  const copy = COPY[message.kind][lang];
  const { html, text } = renderEmail({
    lang,
    preheader: copy.preheader,
    heading: copy.heading,
    intro: copy.intro,
    details: message.referenceNumber ? [{ label: REFERENCE_LABEL[lang], value: message.referenceNumber }] : undefined,
    cta: copy.cta && message.link ? { label: copy.cta, url: message.link } : undefined,
    outro: copy.outro,
  });
  return await enqueueEmail(ctx, {
    kind: message.kind,
    to: message.to,
    language: lang,
    subject: copy.subject,
    html,
    text,
    applicationId: message.applicationId,
    clientId: message.clientId,
  });
}

const STATUS_EMAIL: Partial<Record<Doc<"applications">["status"], EmailKind>> = {
  Waitlisted: "Waitlisted",
  Enrolled: "Approved",
  Rejected: "Declined",
};

/**
 * After an application's status changes, email the applicant if they asked
 * for email updates on the public form. Sends at most once per status.
 */
export async function queueStatusEmail(
  ctx: MutationCtx,
  applicationId: Id<"applications">,
  newStatus: Doc<"applications">["status"]
): Promise<boolean> {
  const kind = STATUS_EMAIL[newStatus];
  if (!kind) return false;
  const app = await ctx.db.get(applicationId);
  if (!app || app.lastApplicantEmailKind === kind) return false;
  const client = await ctx.db.get(app.clientId);
  if (!client || !client.email || client.emailUpdates !== true) return false;
  await queueApplicantEmail(ctx, {
    kind,
    to: client.email,
    language: client.preferredLanguage ?? "en",
    referenceNumber: app.referenceNumber,
    applicationId: app._id,
    clientId: client._id,
  });
  await ctx.db.patch(app._id, { lastApplicantEmailKind: kind });
  return true;
}
