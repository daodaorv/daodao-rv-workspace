-- Only untouched system defaults. A manual edit or deactivation creates a later revision.
UPDATE HandoffProject p
JOIN HandoffProjectRevision r ON r.projectCode = p.code AND r.version = p.currentVersion
SET p.active = TRUE
WHERE p.currentVersion = 1 AND p.active = FALSE
  AND r.actorId = 'system:handoff'
  AND p.code = CONCAT('system_handoff_', r.`trigger`);
