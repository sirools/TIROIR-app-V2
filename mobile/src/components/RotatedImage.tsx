// Une image affichée avec sa rotation (object_images.rotation).
//
// Sans rotation, c'est une <Image> ordinaire. Avec un quart de tour, la
// boîte de l'image est mesurée, l'image est posée dans une boîte aux
// côtés échangés, centrée, puis tournée : « cover » et « contain » gardent
// alors le même sens qu'avant, sur la photo redressée.
import { useState } from 'react'
import { Image, StyleSheet, View, type ImageProps, type StyleProp, type ImageStyle } from 'react-native'
import { isQuarterTurn, photoRotation } from '@/lib/photoRotation'

type Props = Omit<ImageProps, 'source' | 'style'> & {
  uri: string
  rotation?: number | null
  style?: StyleProp<ImageStyle>
}

export default function RotatedImage({ uri, rotation, style, ...rest }: Props) {
  const r = photoRotation(rotation)
  const [box, setBox] = useState<{ width: number; height: number } | null>(null)

  if (r === 0) return <Image source={{ uri }} style={style} {...rest} />

  const swap = isQuarterTurn(r)
  const w = box ? (swap ? box.height : box.width) : 0
  const h = box ? (swap ? box.width : box.height) : 0
  return (
    <View
      style={[style as object, s.clip]}
      onLayout={e => {
        const { width, height } = e.nativeEvent.layout
        setBox(prev => (prev && prev.width === width && prev.height === height ? prev : { width, height }))
      }}
    >
      {box && (
        <Image
          source={{ uri }}
          {...rest}
          style={{
            position: 'absolute',
            width: w,
            height: h,
            left: (box.width - w) / 2,
            top: (box.height - h) / 2,
            transform: [{ rotate: `${r}deg` }],
          }}
        />
      )}
    </View>
  )
}

const s = StyleSheet.create({ clip: { overflow: 'hidden' } })
