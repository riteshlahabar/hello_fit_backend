import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AdminAuthController, AuthController } from './auth.controller';
import { AuthService } from './auth.service';
import { OtpService } from './otp.service';
import { TokenService } from './token.service';
import { AccountProvisioningService } from './account-provisioning';
import { AuthIntentService } from './auth-intent';
import { DeviceModule } from '../device/device.module';
import { SignInService } from './sign-in.service';
import { AdminLoginService } from './admin-login.service';
import { FirebaseAuthService } from './firebase/firebase-auth.service';
import { FirebaseIdTokenVerifier } from './firebase/firebase-id-token';
import { GooglePublicKeys } from './firebase/google-public-keys';
import { OtpTestNumbers } from './otp-test-numbers';

/**
 * JwtModule is registered without a secret on purpose: access and refresh
 * tokens use different secrets, so each sign/verify call passes its own.
 */
@Module({
  imports: [JwtModule.register({}), DeviceModule],
  controllers: [AuthController, AdminAuthController],
  providers: [
    AuthService,
    OtpService,
    TokenService,
    AccountProvisioningService,
    AuthIntentService,
    SignInService,
    AdminLoginService,
    FirebaseAuthService,
    FirebaseIdTokenVerifier,
    GooglePublicKeys,
    OtpTestNumbers,
  ],
  exports: [AuthService, TokenService],
})
export class AuthModule {}
