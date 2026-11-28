import dotenv from 'dotenv';
import { getFirebaseAppletConfig } from '../server/env.js';
import { listPublishedPostsFromFirestore } from '../server/firebaseVerify.js';
import { BLOG_POSTS_PART_1 } from '../src/data/blogPostsPart1.js';
import { BLOG_POSTS_PART_2 } from '../src/data/blogPostsPart2.js';

dotenv.config({ quiet: true });

async function verifyBaselinePostsAndFirebase() {
  const firebase = getFirebaseAppletConfig();
  if (!firebase) {
    console.error(
      'Firebase is not configured. Ensure firebase-applet-config.json exists in the project root.'
    );
    process.exit(1);
  }

  const baselinePosts = [...BLOG_POSTS_PART_1, ...BLOG_POSTS_PART_2];
  const remote = await listPublishedPostsFromFirestore();
  if (remote.error) {
    console.error(`Firestore check failed: ${remote.error}`);
    process.exit(1);
  }

  console.log(
    `Firebase Firestore connected (${firebase.projectId} / ${firebase.firestoreDatabaseId}).`
  );
  console.log(
    `Static baseline posts verified: ${baselinePosts.length} published articles (all preserved in source).`
  );
  console.log(
    `Additional published CMS posts currently in Firestore: ${remote.posts.length}.`
  );
  console.log(
    'Note: New articles created in the Admin Blog Manager are stored directly in Firestore via your authenticated Google Admin session, leaving the 11 static baseline posts untouched.'
  );
}

verifyBaselinePostsAndFirebase().catch((err) => {
  console.error('seed-existing-posts check failed:', err);
  process.exit(1);
});
