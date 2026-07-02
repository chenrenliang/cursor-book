import fs from 'fs'
// const buffer = fs.readFileSync('h.7z')
// const base64 = buffer.toString('base64')
// fs.writeFileSync('output8.txt', base64)


import CryptoJS from 'crypto-js'

const secret = 'solaris2026'

// const encrypted = CryptoJS.AES.encrypt(
//   base64,
//   secret
// ).toString()

// fs.writeFileSync('output5.txt', encrypted)

// output5.txt 是 AES 加密后的密文；aaa.txt 已是解密后的 base64，不能直接 decrypt
const encrypted = fs.readFileSync('aaa.txt', 'utf8')
const bytes = CryptoJS.AES.decrypt(encrypted, secret)
const text = bytes.toString(CryptoJS.enc.Utf8)

// fs.writeFileSync('output9.txt', text)

const buffer2 = Buffer.from(text, 'base64')

fs.writeFileSync('./output-3.7z', buffer2)
