import { notifRepo } from '../../../../../lib/repositories/notification.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { requireAdmin } from '../../../../../lib/admin.js';

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    return errorResponse(error, request);
  }
};

async function handleGET() {
  await requireAdmin();

  const newUsers = await notifRepo.raw(
    `SELECT COUNT(*) as count FROM Utilisateur WHERE date_creation >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
    []
  );

  // Rien sur les rapports ni les chantiers : ils appartiennent aux entreprises
  const newMessages = await notifRepo.raw(
    `SELECT COUNT(*) as count FROM Message WHERE date_creation >= DATE_SUB(NOW(), INTERVAL 24 HOUR)`,
    []
  );

  const recentLogins = await notifRepo.raw(
    `SELECT COUNT(*) as count FROM Utilisateur WHERE derniere_connexion >= DATE_SUB(NOW(), INTERVAL 1 HOUR)`,
    []
  );

  const notifications = [];
  if (newUsers[0]?.count > 0) {
    notifications.push({
      type: 'user',
      title: 'Nouveaux utilisateurs',
      message: `${newUsers[0].count} nouveau(x) utilisateur(s) inscrit(s) aujourd'hui`,
      time: 'Aujourd\'hui'
    });
  }

  if (newMessages[0]?.count > 0) {
    notifications.push({
      type: 'message',
      title: 'Nouveaux messages',
      message: `${newMessages[0].count} nouveau(x) message(s) reçu(s) aujourd'hui`,
      time: 'Aujourd\'hui'
    });
  }

  if (recentLogins[0]?.count > 0) {
    notifications.push({
      type: 'user',
      title: 'Activité récente',
      message: `${recentLogins[0].count} utilisateur(s) connecté(s) récemment`,
      time: 'Il y a 1h'
    });
  }

  return successResponse(notifications);
}

export const GET = apiHandler(handleGET);
