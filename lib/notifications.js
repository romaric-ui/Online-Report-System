// API pour créer une notification
import { connectDB } from './database.js';

export async function createNotification({ userId, type, titre, message, lien = null }) {
  try {
    const db = await connectDB();

    await db.execute(
      'INSERT INTO Notification (id_utilisateur, type_notification, titre, contenu, lien) VALUES (?, ?, ?, ?, ?)',
      [userId, type || 'systeme', titre, message || null, lien]
    );

    return { success: true };
  } catch (error) {
    console.error('Erreur création notification:', error);
    return { success: false, error: error.message };
  }
}
