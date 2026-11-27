import {
  BLOG_CATEGORIES,
  BLOG_POSTS_PART_1,
  type BlogCategory,
  type BlogPost,
} from './blogPostsPart1.ts';
import { BLOG_POSTS_PART_2 } from './blogPostsPart2.ts';

export { BLOG_CATEGORIES, type BlogCategory, type BlogPost };

export const BLOG_POSTS: BlogPost[] = [...BLOG_POSTS_PART_1, ...BLOG_POSTS_PART_2];
