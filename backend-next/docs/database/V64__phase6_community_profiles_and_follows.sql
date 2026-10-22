-- Phase 6：社区用户主页与关注关系。
SET NAMES utf8mb4;

CREATE TABLE IF NOT EXISTS community_follow (
  id BIGINT PRIMARY KEY AUTO_INCREMENT,
  follower_id BIGINT NOT NULL,
  followed_id BIGINT NOT NULL,
  created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
  CONSTRAINT fk_community_follow_follower FOREIGN KEY (follower_id) REFERENCES sys_user(user_id),
  CONSTRAINT fk_community_follow_followed FOREIGN KEY (followed_id) REFERENCES sys_user(user_id),
  CONSTRAINT ck_community_follow_not_self CHECK (follower_id <> followed_id),
  UNIQUE KEY uk_community_follow (follower_id,followed_id),
  KEY idx_community_follow_followed (followed_id,created_at)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci COMMENT='社区用户关注关系';
