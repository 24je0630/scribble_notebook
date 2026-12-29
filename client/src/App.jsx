
import { useEffect, useRef, useState } from 'react'
import socket from './services/socket'
import Whiteboard from './components/whiteboard'
import './App.css'

const ICE_SERVERS = {
  iceServers: [
    {
      urls: 'stun:stun.l.google.com:19302'
    }
  ]
}

function App() {
  const [meetingId, setMeetingId] = useState('')
  const [username, setUsername] = useState('')
  const [joined, setJoined] = useState(false)
  const [participants, setParticipants] = useState([])
  const [error, setError] = useState('')
  const [micOn, setMicOn] = useState(false)
  const [messages, setMessages] = useState([])
  const [connectingAudio, setConnectingAudio] = useState(false)

  const [boards, setBoards] = useState([])
  const [activeBoardId, setActiveBoardId] = useState(null)

  const localStreamRef = useRef(null)
  const peerConnectionRef = useRef(null)
  const remoteAudioRef = useRef(null)
  const pendingCandidatesRef = useRef([])
  const joinedMeetingRef = useRef(false)
  const peerIdRef = useRef(null)

  // Close existing peer connection.
  const closePeerConnection = () => {
    if (peerConnectionRef.current) {
      peerConnectionRef.current.ontrack = null
      peerConnectionRef.current.onicecandidate = null
      peerConnectionRef.current.close()
      peerConnectionRef.current = null
    }

    peerIdRef.current = null
    pendingCandidatesRef.current = []

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null
    }
  }

  // Create WebRTC peer connection.
  const createPeerConnection = (peerId) => {
    if (
      peerConnectionRef.current &&
      peerIdRef.current === peerId
    ) {
      return peerConnectionRef.current
    }

    closePeerConnection()

    const pc = new RTCPeerConnection(ICE_SERVERS)

    peerConnectionRef.current = pc
    peerIdRef.current = peerId

    const localStream = localStreamRef.current

    if (localStream) {
      localStream.getAudioTracks().forEach(track => {
        pc.addTrack(track, localStream)
      })
    }

    pc.ontrack = (event) => {
      if (remoteAudioRef.current && event.streams[0]) {
        remoteAudioRef.current.srcObject = event.streams[0]

        remoteAudioRef.current.play().catch(err => {
          console.log(
            'Remote audio playback needs user interaction:',
            err
          )
        })
      }
    }

    pc.onicecandidate = (event) => {
      if (event.candidate) {
        socket.emit('webrtc-ice-candidate', {
          targetId: peerId,
          data: event.candidate
        })
      }
    }

    pc.onconnectionstatechange = () => {
      console.log('WebRTC connection:', pc.connectionState)

      if (pc.connectionState === 'connected') {
        setConnectingAudio(false)
        setError('')
      }

      if (
        pc.connectionState === 'failed' ||
        pc.connectionState === 'disconnected'
      ) {
        setConnectingAudio(true)
      }
    }

    return pc
  }

  // Start audio connection.
  const startAudioConnection = async (peerId) => {
    try {
      setConnectingAudio(true)

      const pc = createPeerConnection(peerId)

      const offer = await pc.createOffer()
      await pc.setLocalDescription(offer)

      socket.emit('webrtc-offer', {
        targetId: peerId,
        data: offer
      })
    } catch (err) {
      console.error('Offer error:', err)
      setError('Could not start audio connection.')
      setConnectingAudio(false)
    }
  }

  // Receive offer.
  const handleOffer = async ({ from, data }) => {
    try {
      const pc = createPeerConnection(from)

      await pc.setRemoteDescription(
        new RTCSessionDescription(data)
      )

      for (const candidate of pendingCandidatesRef.current) {
        await pc.addIceCandidate(
          new RTCIceCandidate(candidate)
        )
      }

      pendingCandidatesRef.current = []

      const answer = await pc.createAnswer()
      await pc.setLocalDescription(answer)

      socket.emit('webrtc-answer', {
        targetId: from,
        data: answer
      })

      setConnectingAudio(true)
    } catch (err) {
      console.error('Offer handling error:', err)
      setError('Could not receive audio connection.')
    }
  }

  // Receive answer.
  const handleAnswer = async ({ from, data }) => {
    try {
      const pc = peerConnectionRef.current

      if (!pc || peerIdRef.current !== from) return

      await pc.setRemoteDescription(
        new RTCSessionDescription(data)
      )

      for (const candidate of pendingCandidatesRef.current) {
        await pc.addIceCandidate(
          new RTCIceCandidate(candidate)
        )
      }

      pendingCandidatesRef.current = []
    } catch (err) {
      console.error('Answer handling error:', err)
    }
  }

  // Receive ICE candidate.
  const handleIceCandidate = async ({ from, data }) => {
    try {
      if (
        !peerConnectionRef.current ||
        peerIdRef.current !== from ||
        !peerConnectionRef.current.remoteDescription
      ) {
        pendingCandidatesRef.current.push(data)
        return
      }

      await peerConnectionRef.current.addIceCandidate(
        new RTCIceCandidate(data)
      )
    } catch (err) {
      console.error('ICE candidate error:', err)
    }
  }

  // Capture microphone.
  const enableMicrophone = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: true,
        video: false
      })

      stream.getAudioTracks().forEach(track => {
        track.enabled = true
      })

      localStreamRef.current = stream
      setMicOn(true)

      return stream
    } catch (err) {
      console.error('Microphone error:', err)
      setMicOn(false)
      setError('Microphone permission denied or unavailable.')
      return null
    }
  }

  // Apply shared board state received from server.
  const applyBoardState = (data) => {
    setBoards(data.boards || [])
    setActiveBoardId(data.activeBoardId || null)
    setMessages(data.messages || [])
  }

  // Socket event listeners.
  useEffect(() => {
    socket.connect()

    const onConnect = () => {
      console.log('Connected to SyncBoard backend')
    }

    const onJoinedMeeting = async (data) => {
      setJoined(true)
      joinedMeetingRef.current = true

      setParticipants(data.participants || [])
      applyBoardState(data)
      setError('')

      const stream = await enableMicrophone()

      if (!joinedMeetingRef.current) {
        stream?.getTracks().forEach(track => track.stop())
        return
      }

      if (stream && data.peers?.length > 0) {
        await startAudioConnection(data.peers[0].id)
      }
    }

    const onUserJoined = (data) => {
      setParticipants(data.participants || [])
    }

    const onUserLeft = (data) => {
      setParticipants(data.participants || [])

      if (data.username && peerIdRef.current) {
        closePeerConnection()
        setConnectingAudio(false)
      }
    }

    const onJoinError = (message) => {
      setError(message)
    }

    const onBoardState = (data) => {
      applyBoardState(data)
    }

    const onChatMessage = (data) => {
     setMessages(prev => [...prev, data])
    }

    const onOffer = handleOffer
    const onAnswer = handleAnswer
    const onIceCandidate = handleIceCandidate

    socket.on('connect', onConnect)
    socket.on('joined-meeting', onJoinedMeeting)
    socket.on('user-joined', onUserJoined)
    socket.on('user-left', onUserLeft)
    socket.on('join-error', onJoinError)
    socket.on('board-state', onBoardState)
    socket.on('chat-message', onChatMessage)

    socket.on('webrtc-offer', onOffer)
    socket.on('webrtc-answer', onAnswer)
    socket.on('webrtc-ice-candidate', onIceCandidate)

    return () => {
      joinedMeetingRef.current = false

      socket.off('connect', onConnect)
      socket.off('joined-meeting', onJoinedMeeting)
      socket.off('user-joined', onUserJoined)
      socket.off('user-left', onUserLeft)
      socket.off('join-error', onJoinError)
      socket.off('board-state', onBoardState)
      socket.off('chat-message', onChatMessage)

      socket.off('webrtc-offer', onOffer)
      socket.off('webrtc-answer', onAnswer)
      socket.off('webrtc-ice-candidate', onIceCandidate)

      closePeerConnection()

      localStreamRef.current?.getTracks().forEach(track => {
        track.stop()
      })

      localStreamRef.current = null
      socket.disconnect()
    }
  }, [])

  // Join meeting.
  const joinMeeting = () => {
    if (!meetingId.trim() || !username.trim()) {
      setError('Enter Meeting ID and Username')
      return
    }

    if (!socket.connected) {
      setError('Backend is not connected')
      return
    }

    setError('')

    socket.emit('join-meeting', {
      meetingId: meetingId.trim(),
      username: username.trim()
    })
  }

  // Create new discussion.
  const createBoard = () => {
    socket.emit('create-board', {
      meetingId: meetingId.trim()
    })
  }

  // Switch shared discussion.
  const switchBoard = (boardId) => {
    if (!boardId || boardId === activeBoardId) return

    socket.emit('switch-board', {
      meetingId: meetingId.trim(),
      boardId
    })
  }

  // Mute / unmute microphone.
  const toggleMic = () => {
    const stream = localStreamRef.current

    if (!stream) {
      setError('Microphone is not available.')
      return
    }

    const nextState = !micOn

    stream.getAudioTracks().forEach(track => {
      track.enabled = nextState
    })

    setMicOn(nextState)
  }

  // Send whiteboard message.
  const sendMessage = (text) => {
    if (!text.trim()) return

    socket.emit('send-message', {
      meetingId: meetingId.trim(),
      message: text.trim()
    })
  }

  // Leave meeting.
  const leaveMeeting = () => {
    if (!window.confirm('Leave this meeting?')) return

    joinedMeetingRef.current = false

    socket.emit('leave-meeting')

    closePeerConnection()

    localStreamRef.current?.getTracks().forEach(track => {
      track.stop()
    })

    localStreamRef.current = null

    setJoined(false)
    setParticipants([])
    setMessages([])
    setBoards([])
    setActiveBoardId(null)
    setMicOn(false)
    setConnectingAudio(false)
    setError('')
  }

  const activeBoard = boards.find(
    board => board.id === activeBoardId
  )

  // JOIN SCREEN.
  if (!joined) {
    return (
      <div style={{
        minHeight: '100vh',
        textAlign: 'center'
      }}>
        <header style={{ padding: '20px' }}>
          <h1 style={{ fontSize: '40px', margin: 20 }}>
            SyncBoard
          </h1>

          <p>Real-Time Collaborative Whiteboard</p>
        </header>

        <div style={{
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: '20px',
          marginTop: '30px'
        }}>
          <h2>Join Meeting</h2>

          <input
            placeholder="Meeting ID"
            value={meetingId}
            onChange={e => setMeetingId(e.target.value)}
            style={{
              padding: '16px',
              width: '300px',
              fontSize: '18px'
            }}
          />

          <input
            placeholder="Username"
            value={username}
            onChange={e => setUsername(e.target.value)}
            style={{
              padding: '16px',
              width: '300px',
              fontSize: '18px'
            }}
          />

          <button
            onClick={joinMeeting}
            style={{ padding: '15px 35px' }}
          >
            Join Meeting
          </button>

          {error && (
            <p style={{ color: 'red' }}>{error}</p>
          )}
        </div>
      </div>
    )
  }

  // MEETING SCREEN.
  return (
    <div style={{
      height: '100dvh',
      display: 'flex',
      flexDirection: 'column',
      overflow: 'hidden',
      background: '#f3f4f6'
    }}>
      <header style={{
        minHeight: '55px',
        flexShrink: 0,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        padding: '0 18px',
        background: '#fff',
        gap: '12px',
        flexWrap: 'wrap'
      }}>
        <strong style={{ fontSize: '23px' }}>
          SyncBoard
        </strong>

        <div style={{
          display: 'flex',
          alignItems: 'center',
          gap: '8px',
          flexWrap: 'wrap',
          justifyContent: 'flex-end'
        }}>
          <span>Meeting: {meetingId}</span>
          <span>|</span>
          <span>
            Participants: {participants.join(', ') || 'None'}
          </span>
        </div>
      </header>

      {/* SHARED DISCUSSION CONTROLS */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        gap: '10px',
        padding: '10px 12px',
        background: '#fff',
        borderTop: '1px solid #eee',
        borderBottom: '1px solid #ddd',
        flexWrap: 'wrap'
      }}>
        <strong>Discussions:</strong>

        <select
          value={activeBoardId || ''}
          onChange={e => switchBoard(e.target.value)}
          style={{
            padding: '8px 12px',
            borderRadius: '6px',
            border: '1px solid #ccc',
            fontSize: '14px',
            maxWidth: '180px'
          }}
        >
          {boards.map(board => (
            <option key={board.id} value={board.id}>
              {board.title}
            </option>
          ))}
        </select>

        <button
          onClick={createBoard}
          style={{
            padding: '8px 14px',
            borderRadius: '6px',
            border: 'none',
            background: '#2563eb',
            color: 'white',
            cursor: 'pointer'
          }}
        >
          + New Discussion
        </button>

        <span style={{
          fontSize: '13px',
          color: '#666'
        }}>
          Everyone is viewing: {activeBoard?.title || 'Loading...'}
        </span>
      </div>

      <main style={{
        flex: 1,
        minHeight: 0,
        padding: '8px'
      }}>
        <Whiteboard
          username={username}
          messages={messages}
          onSendMessage={sendMessage}
        />
      </main>

      <footer style={{
        minHeight: '60px',
        flexShrink: 0,
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        gap: '15px',
        background: '#fff',
        borderTop: '1px solid #ddd',
        flexWrap: 'wrap'
      }}>
        <button onClick={toggleMic}>
          {micOn ? '🎙 Mic On' : '🔇 Mic Off'}
        </button>

        <span style={{
          fontSize: '13px',
          color: '#555'
        }}>
          {connectingAudio
            ? 'Connecting audio...'
            : participants.length === 2
              ? 'Audio connection ready'
              : 'Waiting for another participant'}
        </span>

        <button
          onClick={leaveMeeting}
          style={{ color: 'red' }}
        >
          Leave Meeting
        </button>
      </footer>

      <audio
        ref={remoteAudioRef}
        autoPlay
        playsInline
      />
    </div>
  )
}

export default App
