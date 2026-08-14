import { collection, getDocs, limit, query } from "firebase/firestore";
import { db } from "../../lib/firebase";

export const dynamic = "force-dynamic";

const collectionNames = ["products", "orders", "customers", "queryHistory"];

async function readCollectionCounts() {
  const results = await Promise.all(
    collectionNames.map(async (collectionName) => {
      const snapshot = await getDocs(
        query(collection(db, collectionName), limit(10))
      );

      return {
        name: collectionName,
        count: snapshot.size
      };
    })
  );

  return results;
}

export default async function FirebaseTestPage() {
  try {
    const counts = await readCollectionCounts();

    return (
      <main style={{ fontFamily: "Arial, sans-serif", padding: 32 }}>
        <h1>Firebase Firestore Test</h1>
        <p style={{ color: "#047857", fontWeight: 700 }}>
          Connection successful.
        </p>
        <ul>
          {counts.map((item) => (
            <li key={item.name}>
              {item.name}: {item.count} sample documents readable
            </li>
          ))}
        </ul>
      </main>
    );
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unknown error";

    return (
      <main style={{ fontFamily: "Arial, sans-serif", padding: 32 }}>
        <h1>Firebase Firestore Test</h1>
        <p style={{ color: "#b91c1c", fontWeight: 700 }}>
          Connection failed.
        </p>
        <pre style={{ whiteSpace: "pre-wrap" }}>{message}</pre>
      </main>
    );
  }
}
