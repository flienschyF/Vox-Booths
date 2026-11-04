import { test, expect, describe } from 'bun:test'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { mkdtemp, unlink, rmdir, writeFile, readFile, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { uploadDirectoryFromUrl, localMediaName, isSafeMediaName, resolveUploadFile, writeLocalMedia } from '../src/lib/media-path'

describe('media filesystem paths (Windows and POSIX rules)',()=>{
  test('Windows file URL decodes spaces and retains the absolute drive',()=>{
    const directory=uploadDirectoryFromUrl(new URL('file:///C:/Project%20Space/uploads/'),true)
    expect(directory).toBe('C:\\Project Space\\uploads\\')
    expect(resolveUploadFile(directory,'shp_m.jpg',path.win32)).toBe('C:\\Project Space\\uploads\\shp_m.jpg')
  })
  test('POSIX file URL decodes spaces as an absolute POSIX path',()=>{
    const directory=uploadDirectoryFromUrl(new URL('file:///var/project%20space/uploads/'),false)
    expect(directory).toBe('/var/project space/uploads/')
    expect(resolveUploadFile(directory,'shp_m.jpg',path.posix)).toBe('/var/project space/uploads/shp_m.jpg')
  })
  test('Windows UNC path conversion is correct without filesystem/network access',()=>{
    expect(uploadDirectoryFromUrl(new URL('file://server/share/uploads/'),true)).toBe('\\\\server\\share\\uploads\\')
  })
  test.each(['https://example.test/uploads/','file:///C:/uploads/%00/','file:///C:/uploads/%2fsecret/'])('invalid file URL %s is rejected',url=>{
    expect(()=>uploadDirectoryFromUrl(new URL(url),true)).toThrow()
  })
  test('POSIX encoded separators and null bytes are rejected',()=>{
    for(const url of ['file:///var/uploads/%2fsecret','file:///var/uploads/%00'])expect(()=>uploadDirectoryFromUrl(new URL(url),false)).toThrow()
  })
  test.each(['shp_a_m_123.jpg','staff_m_123.webp','shp-a_m_123.mp4'])('valid server basename %s remains unchanged',name=>{
    expect(isSafeMediaName(name)).toBe(true)
  })
  test('storage key flattening preserves existing successful URL names',()=>{
    expect(localMediaName('shp_a/m_123.jpg')).toBe('shp_a_m_123.jpg')
  })
  test.each(['','.', '..','../secret','..\\secret','/secret','\\secret','C:\\secret','C:secret',
    'file:///C:/secret','name%2fsecret','bad\0.jpg','bad name.jpg','file.','file ','CON','con.jpg','AUX.png','LPT1.mp4','COM9.txt','x..y.jpg','a'.repeat(241)])('unsafe basename %p is rejected on both platforms',name=>{
    expect(isSafeMediaName(name)).toBe(false)
    expect(()=>resolveUploadFile('C:\\uploads',name,path.win32)).toThrow()
    expect(()=>resolveUploadFile('/var/uploads',name,path.posix)).toThrow()
  })
  test.each(['../m.jpg','shp/../m.jpg','shp//m.jpg','shp\\m.jpg','shp/m.jpg/..','/shp/m.jpg','CON/m.jpg'])('unsafe storage key %p is rejected',key=>{
    expect(()=>localMediaName(key)).toThrow()
  })
  test.each(['','relative/uploads','C:uploads','bad\0path'])('invalid Windows directory %p is rejected',directory=>{
    expect(()=>resolveUploadFile(directory,'m.jpg',path.win32)).toThrow()
  })
  test.each(['','relative/uploads','bad\0path'])('invalid POSIX directory %p is rejected',directory=>{
    expect(()=>resolveUploadFile(directory,'m.jpg',path.posix)).toThrow()
  })
})

test('real local write creates the intended upload directory and preserves file bytes',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'vb-media-')),directory=path.join(root,'uploads'),name='shp_m.jpg'
  const target=path.join(directory,name)
  try {
    const decoded=uploadDirectoryFromUrl(pathToFileURL(directory+path.sep))
    await writeLocalMedia(decoded,name,new File([new Uint8Array([1,2,3,255])],'../ignored.jpg',{type:'image/jpeg'}))
    expect((await stat(directory)).isDirectory()).toBe(true)
    expect([...await readFile(target)]).toEqual([1,2,3,255])
  } finally {
    await unlink(target).catch(e=>{if(e.code!=='ENOENT')throw e})
    await rmdir(directory).catch(e=>{if(e.code!=='ENOENT')throw e})
    await rmdir(root)
  }
})
test('invalid write names fail before creating a directory or escaping storage',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'vb-media-')),directory=path.join(root,'uploads')
  try {
    await expect(writeLocalMedia(directory,'../escape.jpg',new File(['x'],'ignored.jpg'))).rejects.toThrow('Invalid media')
    expect(await Bun.file(path.join(root,'escape.jpg')).exists()).toBe(false)
    await expect(stat(directory)).rejects.toMatchObject({code:'ENOENT'})
  } finally {await rmdir(root)}
})
test('a non-directory storage location fails without replacing the existing file',async()=>{
  const root=await mkdtemp(path.join(tmpdir(),'vb-media-')),file=path.join(root,'not-a-directory')
  try {
    await writeFile(file,'sentinel')
    await expect(writeLocalMedia(file,'m.jpg',new File(['x'],'ignored.jpg'))).rejects.toThrow()
    expect(await readFile(file,'utf8')).toBe('sentinel')
  } finally {await unlink(file);await rmdir(root)}
})
