import * as Picker from 'expo-image-picker'
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator'

export type Photo = { uri: string; data: string; kb: number }
// made as small as it can be while the print stays readable: 1200 dots on the long side, then lower quality until it fits
export async function shrink(a: { uri: string; width: number; height: number }): Promise<Photo> {
  const long = Math.max(a.width, a.height), resize = a.width >= a.height ? { width: Math.min(1200, long) } : { height: Math.min(1200, long) }
  for (const compress of [0.4, 0.25, 0.12]) {
    const r = await manipulateAsync(a.uri, [{ resize }], { compress, format: SaveFormat.JPEG, base64: true }), kb = Math.round(r.base64!.length * 0.75 / 1024)
    if (kb <= 150 || compress === 0.12) return { uri: r.uri, data: 'data:image/jpeg;base64,' + r.base64, kb }
  }
  throw new Error('That photo could not be read')
}
// null: the person changed their mind. 'denied': the phone refuses the camera
export async function take(camera: boolean): Promise<Photo | null | 'denied'> {
  if (camera && !(await Picker.requestCameraPermissionsAsync()).granted) return 'denied'
  const r = camera ? await Picker.launchCameraAsync({ quality: 1 }) : await Picker.launchImageLibraryAsync({ mediaTypes: ['images'], quality: 1 })
  return r.canceled ? null : shrink(r.assets[0])
}
