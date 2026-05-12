import {
  TASK_ACTION_DRAFT_STORAGE_KEY,
  listTaskActionDraftsFromStorage,
  removeTaskActionDraftFromStorage,
  saveTaskActionDraftToStorage
} from './task-action-drafts.mjs'

export { TASK_ACTION_DRAFT_STORAGE_KEY }

export function listTaskActionDrafts() {
  return listTaskActionDraftsFromStorage(uni)
}

export function saveTaskActionDraft(draft) {
  return saveTaskActionDraftToStorage(uni, draft)
}

export function removeTaskActionDraft(draftKey) {
  return removeTaskActionDraftFromStorage(uni, draftKey)
}
