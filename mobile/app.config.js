// notifications need Firebase's file; without it the app is built with them switched off
const { existsSync } = require('node:fs')
const firebase = existsSync(__dirname + '/google-services.json')
module.exports = { expo: {
  name: 'SmartSplit', slug: 'smartsplit', version: process.env.EXPO_PUBLIC_VERSION ?? '3.0.0', orientation: 'portrait', icon: './assets/icon.png', userInterfaceStyle: 'automatic', scheme: 'smartsplit',
  android: { package: 'com.smartsplit.app', versionCode: Number(process.env.BUILD ?? 4), blockedPermissions: ['android.permission.RECORD_AUDIO', 'android.permission.SYSTEM_ALERT_WINDOW'], ...(firebase && { googleServicesFile: './google-services.json' }) },
  plugins: ['expo-secure-store', 'expo-font', 'expo-sharing', ['expo-image-picker', { cameraPermission: 'SmartSplit uses the camera to add a receipt photo.', photosPermission: 'SmartSplit uses your photos to add a receipt.', microphonePermission: false }], ['expo-notifications', { color: '#0b3f9f', defaultChannel: 'default' }]],
} }
