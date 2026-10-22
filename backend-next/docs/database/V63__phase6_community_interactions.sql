-- Phase 6：社区用户侧公开读取、发帖、评论和点赞/收藏。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS community_comment (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  post_id BIGINT NOT NULL,
  author_id BIGINT NOT NULL,
  body VARCHAR(1000) NOT NULL,
  status VARCHAR(16) NOT NULL DEFAULT 'visible',
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_community_comment_post FOREIGN KEY (post_id) REFERENCES content_post(id),
  CONSTRAINT fk_community_comment_author FOREIGN KEY (author_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_community_comment_status CHECK (status IN ('visible','hidden')),
  KEY idx_community_comment_post (post_id,status,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区评论';

CREATE TABLE IF NOT EXISTS community_reaction (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  post_id BIGINT NOT NULL,
  account_id BIGINT NOT NULL,
  reaction_type VARCHAR(16) NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_community_reaction_post FOREIGN KEY (post_id) REFERENCES content_post(id),
  CONSTRAINT fk_community_reaction_account FOREIGN KEY (account_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_community_reaction_type CHECK (reaction_type IN ('like','favorite')),
  UNIQUE KEY uk_community_reaction (post_id,account_id,reaction_type),
  KEY idx_community_reaction_post (post_id,reaction_type)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区点赞收藏';
