import mongoose from 'mongoose';

/**
 * Executes database work inside a MongoDB ACID transaction using a Mongoose ClientSession.
 * Note: Do NOT perform external network operations inside the callback.
 */
export async function runInTransaction(work) {
  const session = await mongoose.startSession();
  try {
    let result;
    await session.withTransaction(async () => {
      result = await work(session);
    });
    return result;
  } finally {
    await session.endSession();
  }
}

export function isTransactionConflictError(error) {
  if (!error) return false;
  if (error.hasErrorLabel?.('TransientTransactionError')) return true;
  return error.code === 112 || error.codeName === 'WriteConflict';
}
