/** Read business text without coercing response envelopes into [object Object]. */
export function responseMessage(response, fallback) {
	if (typeof response === 'string') return response.trim() || fallback
	if (!response || typeof response !== 'object') return fallback
	const data = response.data
	if (typeof data === 'string' && data.trim()) return data
	if (data && typeof data === 'object') {
		const nested = responseMessage(data, '')
		if (nested) return nested
	}
	for (const key of ['msg', 'message', 'errMsg']) {
		if (typeof response[key] === 'string' && response[key].trim()) return response[key]
	}
	return fallback
}
