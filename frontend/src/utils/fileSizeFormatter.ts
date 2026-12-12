// File size formatting utility
export const formatFileSize = (bytes: number) => {
  if (bytes === 0) return '0 Bytes';
  if (!Number.isFinite(bytes)) return 'N/A';
  
  const k = 1024;
  const sizes = ['Bytes', 'KB', 'MB', 'GB'];
  const absoluteBytes = Math.abs(bytes);
  const i = Math.floor(Math.log(absoluteBytes) / Math.log(k));
  if (i >= sizes.length) return 'N/A';
  
  const sign = bytes < 0 ? '-' : '';
  return sign + parseFloat((absoluteBytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
};

// Calculate percentage saved
export const calculateSavedPercentage = (originalBytes: number, convertedBytes: number) => {
  if (!Number.isFinite(originalBytes) || !Number.isFinite(convertedBytes) || originalBytes <= 0) return 0;
  const saved = originalBytes - convertedBytes;
  return (saved / originalBytes) * 100;
};
