import QRCode from 'qrcode';

export const generateAndDownloadQR = async (data: string, fileName: string) => {
  try {
    const url = await QRCode.toDataURL(data, {
      width: 400,
      margin: 2,
      color: {
        dark: '#0056b3', // Medical Blue
        light: '#ffffff',
      },
    });
    
    const link = document.createElement('a');
    link.href = url;
    link.download = `QR_${fileName}.png`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } catch (err) {
    console.error('Error generating QR code:', err);
  }
};
