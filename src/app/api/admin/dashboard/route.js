import { userRepo } from '../../../../../lib/repositories/user.repository.js';
import { messageRepo } from '../../../../../lib/repositories/message.repository.js';
import { successResponse, errorResponse } from '../../../../../lib/api-response.js';
import { requireAdmin } from '../../../../../lib/admin.js';

// Tableau de bord de la plateforme : comptes, entreprises, messages.
// Rien sur les chantiers ni les rapports : ils appartiennent aux entreprises.

const apiHandler = (handler) => async (request, context) => {
  try {
    return await handler(request, context);
  } catch (error) {
    console.error('API admin/dashboard error:', error);
    return errorResponse(error, request);
  }
};

async function handleGET() {
  await requireAdmin();

  const usersCount = await userRepo.count();
  const newUsersCountRows = await userRepo.raw(
    'SELECT COUNT(*) as newCount FROM Utilisateur WHERE DATE(date_creation) >= DATE_SUB(CURDATE(), INTERVAL 30 DAY)',
    []
  );
  const previousMonthUsersRows = await userRepo.raw(
    'SELECT COUNT(*) as prevCount FROM Utilisateur WHERE DATE(date_creation) >= DATE_SUB(CURDATE(), INTERVAL 60 DAY) AND DATE(date_creation) < DATE_SUB(CURDATE(), INTERVAL 30 DAY)',
    []
  );

  const previousCount = previousMonthUsersRows[0]?.prevCount || 0;
  const newCount = newUsersCountRows[0]?.newCount || 0;
  const growth = previousCount > 0
    ? Math.round(((newCount - previousCount) / previousCount) * 100)
    : newCount > 0 ? 100 : 0;

  const usersBlocked = await userRepo.count('statut = ?', ['bloque']);
  const messagesUnread = await messageRepo.count('statut = ?', ['non_lu']);
  const entreprisesRows = await userRepo.raw('SELECT COUNT(*) AS total FROM Entreprise', []);

  const recentUsers = await userRepo.raw(`
    SELECT u.id_utilisateur, u.nom, u.prenom, u.email, u.statut, u.date_creation, e.nom AS entreprise_nom
    FROM Utilisateur u
    LEFT JOIN Entreprise e ON e.id_entreprise = u.id_entreprise
    ORDER BY u.date_creation DESC
    LIMIT 10
  `, []);

  return successResponse({
    users: {
      total: usersCount || 0,
      new: newCount,
      growth,
      blocked: usersBlocked || 0,
    },
    entreprises: { total: Number(entreprisesRows[0]?.total) || 0 },
    messages: { unread: messagesUnread || 0 },
    recentUsers: recentUsers || [],
  });
}

export const GET = apiHandler(handleGET);
