DELETE FROM `TourBookingRefund` WHERE `status` = 'legacy_review';
DELETE FROM `CampsiteBookingRefund` WHERE `status` = 'legacy_review';

UPDATE `Conversation` AS c
JOIN `ReceptionChannelAccount` AS a ON a.`id` = c.`channelAccountId`
SET c.`replyMode` = 'native'
WHERE c.`replyMode` = 'legacy_wechat'
  AND c.`source` = 'wechat' AND a.`channel` = 'wechat' AND a.`mode` = 'native';

DELETE FROM `Conversation` WHERE `replyMode` = 'legacy_wechat';

ALTER TABLE `TourBookingRefund` ADD CONSTRAINT `TourBookingRefund_status_check`
  CHECK (`status` IN ('pending', 'processing', 'succeeded', 'failed', 'rejected', 'needs_review'));
ALTER TABLE `CampsiteBookingRefund` ADD CONSTRAINT `CampsiteBookingRefund_status_check`
  CHECK (`status` IN ('pending', 'processing', 'succeeded', 'failed', 'rejected', 'needs_review'));
ALTER TABLE `Conversation` ADD CONSTRAINT `Conversation_replyMode_check`
  CHECK (`replyMode` IN ('internal', 'inbox', 'native'));
