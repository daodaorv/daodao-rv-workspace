export async function submitTransferProof({ baseUrl, authorization, orderNo, remark, filename, pngBytes, fetchImpl = fetch }) {
  const formData = new FormData()
  formData.set('file', new Blob([pngBytes], { type: 'image/png' }), filename)
  const uploadResponse = await fetchImpl(`${baseUrl}/v1/payments/transfer-proof/upload?orderNo=${encodeURIComponent(orderNo)}`, {
    method: 'POST',
    headers: { Authorization: authorization },
    body: formData
  })
  const uploaded = await uploadResponse.json().catch(() => null)
  if (!uploadResponse.ok || uploaded?.code !== 0 || !uploaded?.data?.assetId) {
    throw new Error(uploaded?.message ?? `transfer proof upload failed: ${uploadResponse.status}`)
  }

  const proofAssetId = uploaded.data.assetId
  const submitResponse = await fetchImpl(`${baseUrl}/v1/payments/transfer-proof`, {
    method: 'POST',
    headers: { Authorization: authorization, 'content-type': 'application/json' },
    body: JSON.stringify({ orderNo, assetIds: [proofAssetId], remark })
  })
  const payload = await submitResponse.json().catch(() => null)
  if (!submitResponse.ok || payload?.code !== 0 || payload?.data?.status !== 'submitted') {
    throw new Error(payload?.message ?? `transfer proof submit failed: ${submitResponse.status}`)
  }
  return { proofAssetId, payload }
}
