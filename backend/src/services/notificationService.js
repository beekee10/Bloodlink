import mongoose from 'mongoose';
import { Notification } from '../models/mongooseModels.js';

/**
 * Create a new notification for a user (supports optional Mongoose session).
 */
async function createNotification(userId, title, message, session = null) {
  const payload = {
    userId: new mongoose.Types.ObjectId(userId),
    title,
    message,
    isRead: false
  };

  const [notifObj] = await Notification.create([payload], session ? { session } : {});
  const res = notifObj.toObject();
  res.id = res._id.toString();
  res.userId = res.userId.toString();
  return res;
}

/**
 * Bulk-insert notifications for multiple users (supports optional Mongoose session).
 */
async function createBulkNotifications(userIds, title, message, session = null) {
  if (!Array.isArray(userIds) || userIds.length === 0) return [];

  const uniqueIds = [...new Set(userIds.map(id => id.toString()))];
  const docs = uniqueIds.map(uid => ({
    userId: new mongoose.Types.ObjectId(uid),
    title,
    message,
    isRead: false
  }));

  const inserted = await Notification.insertMany(docs, session ? { session } : {});
  return inserted.map(n => {
    const obj = n.toObject();
    obj.id = obj._id.toString();
    obj.userId = obj.userId.toString();
    return obj;
  });
}

/**
 * Find all notifications for a specific user.
 */
async function findManyByUserId(userId) {
  const notifications = await Notification.find({ userId: new mongoose.Types.ObjectId(userId) })
    .sort({ createdAt: -1 })
    .lean();

  return notifications.map(n => ({
    ...n,
    id: n._id.toString(),
    userId: n.userId.toString()
  }));
}

/**
 * Mark a specific notification as read, scoped to the owning user.
 */
async function markAsRead(id, userId) {
  const notif = await Notification.findOneAndUpdate(
    { _id: new mongoose.Types.ObjectId(id), userId: new mongoose.Types.ObjectId(userId) },
    { isRead: true },
    { returnDocument: 'after' }
  ).lean();

  if (notif) {
    notif.id = notif._id.toString();
    notif.userId = notif.userId.toString();
  }
  return notif;
}

export {
  createNotification,
  createBulkNotifications,
  findManyByUserId,
  markAsRead
};
