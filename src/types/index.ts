export interface FirestoreWork {
  id?: string;
  authorId: string;
  title: string;
  type: string;
  status: 'draft' | 'published' | 'archived';
  content?: string;
  /** Above zero means listed for sale and paywalled; absent or zero is free. */
  price?: number;
  currency?: 'NGN' | 'USD';
  viewCount: number;
  likeCount: number;
  tags: string[];
  createdAt: FirebaseFirestore.Timestamp;
  updatedAt: FirebaseFirestore.Timestamp;
}

export interface FirestoreUser {
  uid: string;
  displayName: string;
  username: string;
  email: string;
  photoURL?: string;
  bio?: string;
  roles: string[];
  isPremium: boolean;
  followersCount: number;
  followingCount: number;
  worksCount: number;
  totalSales: number;
  streakCount: number;
}

export interface PaginationQuery {
  page?: number;
  limit?: number;
  cursor?: string;
}
