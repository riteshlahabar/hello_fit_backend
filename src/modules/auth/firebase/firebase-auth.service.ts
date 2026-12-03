import { Injectable, Logger } from '@nestjs/common';
import { SignInService } from '../sign-in.service';
import { assertRegistrationDetails } from '../auth-intent';
import { FirebaseIdTokenVerifier } from './firebase-id-token';
import type { AppSession } from '../app-session';
import type { FirebaseSignInDto } from '../dto/firebase-auth.dto';

/**
 * The Firebase half of sign-in (client, 03-12-2026): the app runs the OTP
 * with Firebase and sends the ID token here; this backend proves the token,
 * then issues **its own** JWT pair exactly as the OTP door does.
 *
 * Firebase is the phone-proof, not the session. Nothing downstream — guards,
 * refresh, device revocation — knows this door exists.
 */
@Injectable()
export class FirebaseAuthService {
  private readonly logger = new Logger(FirebaseAuthService.name);

  constructor(
    private readonly verifier: FirebaseIdTokenVerifier,
    private readonly signIn: SignInService,
  ) {}

  async signInWithIdToken(
    dto: FirebaseSignInDto,
    requestIp?: string,
  ): Promise<AppSession> {
    assertRegistrationDetails(dto.intent, dto.role, dto.registration);

    const proven = await this.verifier.verify(dto.idToken);

    this.logger.debug(`Firebase sign-in uid=${proven.firebaseUid}`);

    return this.signIn.signIn(
      {
        mobile: proven.mobile,
        role: dto.role,
        intent: dto.intent,
        registration: dto.registration,
        device: dto.device,
      },
      'firebase',
      requestIp,
    );
  }
}
