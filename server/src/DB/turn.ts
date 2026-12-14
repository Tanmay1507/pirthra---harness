import mongoose, { Schema, Types } from 'mongoose';
import { ProviderId, TurnRole } from '../../shared/types';

export interface ITurn {
  sessionId: Types.ObjectId;
  turnIndex: number;
  role: TurnRole;
  content: string;
  provider?: ProviderId;
  model?: string;
  artifactIds: Types.ObjectId[];
  tokenCount: number;
  isCompacted: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const TurnSchema = new Schema<ITurn>(
  {
    sessionId: {
      type: Schema.Types.ObjectId,
      ref: 'Session',
      required: true,
    },
    turnIndex: {
      type: Number,
      required: true,
    },
    role: {
      type: String,
      enum: ['user', 'assistant', 'system'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    provider: {
      type: String,
      enum: ['gemini', 'openrouter'],
    },
    model: {
      type: String,
    },
    artifactIds: [
      {
        type: Schema.Types.ObjectId,
        ref: 'Artifact',
      },
    ],
    tokenCount: {
      type: Number,
      required: true,
      default: 0,
    },
    isCompacted: {
      type: Boolean,
      default: false,
    },
  },
  { timestamps: true }
);

// Compound unique index: ensures fast tail queries (turnIndex > compactedUpToTurnIndex)
// and prevents duplicate turn numbers within the same session
TurnSchema.index({ sessionId: 1, turnIndex: 1 }, { unique: true });

export const Turn = mongoose.model<ITurn>('Turn', TurnSchema);