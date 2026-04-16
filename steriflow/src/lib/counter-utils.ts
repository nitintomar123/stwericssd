import { db } from '../firebase';
import { doc, runTransaction } from 'firebase/firestore';

/**
 * Generates a unique 4-digit tracking ID for a transaction.
 * It uses a Firestore transaction to increment a counter and wraps around at 9999.
 */
export async function getNextTrackingId(): Promise<string> {
  const counterRef = doc(db, 'counters', 'transactions');
  
  try {
    const nextId = await runTransaction(db, async (transaction) => {
      const counterDoc = await transaction.get(counterRef);
      
      let currentCount = 0;
      if (counterDoc.exists()) {
        currentCount = counterDoc.data().count || 0;
      }
      
      // Increment and wrap around at 9999 (0001 to 9999)
      const nextCount = (currentCount % 9999) + 1;
      
      transaction.set(counterRef, { count: nextCount }, { merge: true });
      
      // Pad with leading zeros to ensure 4 digits
      return nextCount.toString().padStart(4, '0');
    });
    
    return nextId;
  } catch (error) {
    console.error("Error generating tracking ID:", error);
    // Fallback to a random 4-digit number if transaction fails
    return Math.floor(1000 + Math.random() * 9000).toString();
  }
}
