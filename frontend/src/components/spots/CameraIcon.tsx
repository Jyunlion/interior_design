const shapes = {
  camera: 'M4 8h3l2-3h6l2 3h3v11H4zM12 16.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7z',
  off: 'M9.5 5H15l2 3h3v10M17.5 19H4V8h3M9.2 11a3.5 3.5 0 0 0 4.8 4.9M3 3l18 18',
  photos: 'M4 5h16v14H4zM4 16l4.5-4.5L13 16l2.5-2.5L20 17M15.5 9.5v.1',
  clear: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17zM8.2 12.3l2.6 2.6 5-5.4',
  next: 'M4 12h15M13 6l6 6-6 6',
  compare: 'M4 5h16v14H4zM12 5v14M15 9h2M15 13h2',
} as const

function CameraIcon({ shape }: { shape: keyof typeof shapes }) {
  return (
    <svg className="camera-icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={shapes[shape]} />
    </svg>
  )
}

export default CameraIcon
