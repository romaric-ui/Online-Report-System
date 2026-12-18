import { NextResponse } from 'next/server';
import { AppError } from './errors/index.js';
import { getToken } from 'next-auth/jwt';
import { logger } from './logger.js';
import { journaliser } from './journal-securite.js';

export function successResponse(data = null, statusCode = 200, meta = null) {
  const body = { success: true };
  if (data !== null) body.data = data;
  if (meta) body.meta = meta;
  return NextResponse.json(body, { status: statusCode });
}

export function createdResponse(data) {
  return successResponse(data, 201);
}

export function paginatedResponse(data, { page, limit, total }) {
  return successResponse(data, 200, {
    page: parseInt(page), limit: parseInt(limit),
    total, totalPages: Math.ceil(total / limit)
  });
}

// Accès refusé (403) : journalisé avec le compte de la session, sans faire attendre la réponse
function journaliserRefus(error, request) {
  (async () => {
    let jeton = null;
    try {
      jeton = await getToken({ req: request, secret: process.env.NEXTAUTH_SECRET });
    } catch { /* session illisible : refus journalisé sans compte */ }
    let chemin = '';
    try { chemin = new URL(request.url).pathname; } catch { /* URL absente */ }
    await journaliser('acces_refuse', {
      request,
      userId: jeton?.userId,
      entrepriseId: jeton?.entrepriseId,
      detail: `${request.method || ''} ${chemin} : ${error.message}`.trim(),
    });
  })().catch(() => {});
}

/** Suppression refusée par une clé étrangère (ligne encore référencée ailleurs). */
export const estEnUsage = (error) => ['ER_ROW_IS_REFERENCED_2', 'ER_ROW_IS_REFERENCED'].includes(error?.code);

export function errorResponse(error, request = null) {
  if (error instanceof AppError) {
    if (error.statusCode >= 500) logger.error(error.message, { stack: error.stack });
    if (error.statusCode === 403 && request) journaliserRefus(error, request);
    return NextResponse.json(
      { success: false, error: { code: error.code, message: error.message } },
      { status: error.statusCode }
    );
  }
  // Clé unique (email, pointage du jour…) : deux envois simultanés ont passé la vérification préalable
  if (error?.code === 'ER_DUP_ENTRY') {
    return NextResponse.json(
      { success: false, error: { code: 'CONFLICT', message: 'Cet élément existe déjà' } },
      { status: 409 }
    );
  }
  // Clé étrangère : la base refuse d'effacer une ligne dont dépend un historique (compte, chantier,
  // ouvrier pointé, matériel sorti…). Les routes concernées précisent le message (estEnUsage).
  if (estEnUsage(error)) {
    return NextResponse.json(
      { success: false, error: { code: 'EN_USAGE', message: 'Suppression impossible : cet élément a un historique' } },
      { status: 409 }
    );
  }
  logger.error('Erreur inattendue', { message: error.message, stack: error.stack });
  return NextResponse.json(
    { success: false, error: { code: 'INTERNAL_ERROR', message: 'Erreur interne' } },
    { status: 500 }
  );
}

export function apiHandler(handler) {
  return async (request, context) => {
    try { return await handler(request, context); }
    catch (error) { return errorResponse(error, request); }
  };
}
