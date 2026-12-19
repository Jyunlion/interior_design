import type { ReactNode } from 'react'
import type { ShareCrew } from '../../api/types.ts'
import { SharedSignerFieldContext, SignerNameContext, useCrewSignerMemory, useSharedSignerFieldState } from '../../lib/signerName.ts'

function knownCrewName(crew: ShareCrew): string {
  return crew.doneBy || crew.confirmedBy || crew.reschedule?.by || crew.labor?.ack?.by || crew.pay?.ack?.by || crew.crewName
}

function CrewSignerProvider({ token, crew, children }: { token: string; crew: ShareCrew; children: ReactNode }) {
  const signer = useCrewSignerMemory(token, knownCrewName(crew))
  const field = useSharedSignerFieldState(signer)
  return (
    <SignerNameContext.Provider value={signer}>
      <SharedSignerFieldContext.Provider value={field}>{children}</SharedSignerFieldContext.Provider>
    </SignerNameContext.Provider>
  )
}

export default CrewSignerProvider
