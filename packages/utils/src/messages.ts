export const RESPONSE_MESSAGES = {
  AUTH: {
    UNAUTHORIZED: {
      code: 'UNAUTHORIZED',
      message: 'You are not authorized to perform this action.',
    },
    OTP: {
      VERFIED: {
        code: 'OTP_VERIFIED',
        message: 'OTP verified successfully',
      },
      EXPIRED: {
        code: 'OTP_EXPIRED',
        message: 'OTP has expired',
      },
      INVALID: {
        code: 'OTP_INVALID',
        message: 'Invalid email or OTP',
      },
      REQUEST: {
        SUCCESS: {
          code: 'OTP_REQUEST_SUCCESS',
          message: 'OTP requested successfully',
        },
        RESENT: {
          code: 'OTP_RESENT',
          message: 'OTP resent successfully',
        },
        EMAIL_ALREADY_EXISTS: {
          code: 'EMAIL_ALREADY_EXISTS',
          message: 'Email already exists',
        },
        already_sent: {
          code: 'OTP_ALREADY_SENT',
          message: (seconds: number) =>
            `Otp already sent. Try again after ${seconds} seconds`,
        },
      },
      LOGIN_SUCCESS: {
        code: 'LOGIN_SUCCESS',
        message: 'Login completed successfully.',
      },
      LOGOUT_SUCCESS: {
        code: 'LOGOUT_SUCCESS',
        message: 'Logout completed successfully.',
      },
      INVALID_CREDENTIALS: {
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid email or password.',
      },
    },
    login: {
      SUCCESS: {
        code: 'LOGIN_SUCCESS',
        message: 'Login completed successfully.',
      },
      FAIL: {
        INVALID_CREDENTIALS: {
          code: 'INVALID_CREDENTIALS',
          message: 'Invalid credentials.',
        },
      },
    },
    oauth: {
      LINK: {
        SUCCESS: {
          code: 'GITHUB_LINK_SUCCESS',
          message: 'GitHub account linked successfully.',
        },
        FAIL: {
          INVALID_OAUTH_RESPONSE: {
            code: 'INVALID_OAUTH_RESPONSE',
            message: 'Invalid GitHub response.',
          },
          ACCOUNT_ALREADY_LINKED: {
            code: 'GITHUB_ACCOUNT_ALREADY_LINKED',
            message: 'This GitHub account is already linked to another user.',
          },
          INVALID_TOKEN: {
            code: 'INVALID_TOKEN',
            message: 'Invalid or expired authentication token.',
          },
          EMAIL_REQUIRED: {
            code: 'GITHUB_EMAIL_REQUIRED',
            message: 'GitHub email is required to complete authentication.',
          },
        },
      },
    },
  },
  USER: {
    FETCH_SUCCESS: {
      code: 'USER_PROFILE_FETCHED',
      message: 'User profile retrieved successfully.',
    },
    CREATE: {
      SUCCESS: {
        code: 'USER_CREATE_SUCCESS',
        message: 'User created successfully',
      },
      FAIL: {
        INVALID_TOKEN: {
          code: 'INVALID_TOKEN',
          message: 'Invalid or expired token.',
        },
        USER_ALREADY_EXISTS: {
          code: 'USER_ALREADY_EXISTS',
          message: 'User already exists.',
        },
      },
    },
    NOTFOUND: {
      code: 'USER_NOT_FOUND',
      message: 'User not found',
    },
  },
  PROJECT: {
    FETCH_SUCCESS: {
      code: 'PROJECT_FETCH_SUCCESS',
      message: 'Project(s) retrieved successfully.',
    },
    CREATE: {
      SUCCESS: {
        code: 'PROJECT_CREATE_SUCCESS',
        message: 'Project created successfully.',
      },
    },
    DELETE_SUCCESS: {
      code: 'PROJECT_DELETE_SUCCESS',
      message: 'Project deleted successfully.',
    },
    NOT_FOUND: {
      code: 'PROJECT_NOT_FOUND',
      message: 'Project not found.',
    },
    UPDATE_SUCCESS: {
      code: 'PROJECT_UPDATE_SUCCESS',
      message: 'Project updated successfully.',
    },
  },
  CONVERSATION: {
    FETCH_SUCCESS: {
      code: 'CONVERSATION_FETCH_SUCCESS',
      message: 'Conversation(s) retrieved successfully.',
    },
    CREATE: {
      SUCCESS: {
        code: 'CONVERSATION_CREATE_SUCCESS',
        message: 'Conversation created successfully.',
      },
    },
    UPDATE_SUCCESS: {
      code: 'CONVERSATION_UPDATE_SUCCESS',
      message: 'Conversation updated successfully.',
    },
    DELETE_SUCCESS: {
      code: 'CONVERSATION_DELETE_SUCCESS',
      message: 'Conversation deleted successfully.',
    },
    NOT_FOUND: {
      code: 'CONVERSATION_NOT_FOUND',
      message: 'Conversation not found.',
    },
  },
  MESSAGE: {
    FETCH_SUCCESS: {
      code: 'MESSAGE_FETCH_SUCCESS',
      message: 'Message(s) retrieved successfully.',
    },
    CREATE: {
      SUCCESS: {
        code: 'MESSAGE_CREATE_SUCCESS',
        message: 'Message created successfully.',
      },
    },
    UPDATE_SUCCESS: {
      code: 'MESSAGE_UPDATE_SUCCESS',
      message: 'Message updated successfully.',
    },
    DELETE_SUCCESS: {
      code: 'MESSAGE_DELETE_SUCCESS',
      message: 'Message deleted successfully.',
    },
    NOT_FOUND: {
      code: 'MESSAGE_NOT_FOUND',
      message: 'Message not found.',
    },
  },
  MEMORY: {
    FETCH_SUCCESS: {
      code: 'MEMORY_FETCH_SUCCESS',
      message: 'Memory retrieved successfully.',
    },
    UPDATE_SUCCESS: {
      code: 'MEMORY_UPDATE_SUCCESS',
      message: 'Memory updated successfully.',
    },
    CLEAR_SUCCESS: {
      code: 'MEMORY_CLEAR_SUCCESS',
      message: 'Memory cleared successfully.',
    },
  },
  STORAGE: {
    PRESIGN_SUCCESS: {
      code: 'STORAGE_PRESIGN_SUCCESS',
      message: 'Upload URL created successfully.',
    },
    CONFIRM_SUCCESS: {
      code: 'STORAGE_CONFIRM_SUCCESS',
      message: 'Upload confirmed successfully.',
    },
    DELETE_SUCCESS: {
      code: 'STORAGE_DELETE_SUCCESS',
      message: 'Upload deleted successfully.',
    },
    URLS_SUCCESS: {
      code: 'STORAGE_URLS_SUCCESS',
      message: 'Signed URLs created successfully.',
    },
    UPLOAD_NOT_FOUND: {
      code: 'STORAGE_UPLOAD_NOT_FOUND',
      message: 'The uploaded file could not be found. Please upload it again.',
    },
    UPLOAD_TOO_LARGE: {
      code: 'STORAGE_UPLOAD_TOO_LARGE',
      message: 'This file is larger than the allowed size.',
    },
    UPLOAD_UNSUPPORTED_TYPE: {
      code: 'STORAGE_UPLOAD_UNSUPPORTED_TYPE',
      message:
        'This file type is not supported. Attach images (png, jpg, webp, gif), documents (pdf, docx) or text and code files.',
    },
    UPLOAD_TYPE_MISMATCH: {
      code: 'STORAGE_UPLOAD_TYPE_MISMATCH',
      message: 'The uploaded file does not match the file type it claims.',
    },
    UPLOAD_UNREADABLE: {
      code: 'STORAGE_UPLOAD_UNREADABLE',
      message: 'The uploaded file could not be read.',
    },
  },
  FILE: {
    FETCH_SUCCESS: {
      code: 'FILE_FETCH_SUCCESS',
      message: 'File retrieved successfully.',
    },
    CREATED: {
      code: 'FILE_CREATED',
      message: 'File created successfully.',
    },
    DUPLICATE_NAME: {
      code: 'FILE_DUPLICATE_NAME',
      message:
        'This file or folder already exists at this location. Please choose a different name.',
    },
    UPDATED: {
      code: 'FILE_UPDATED',
      message: 'File updated successfully',
    },
    DLETED: {
      code: 'FILE_DELETED_',
      message: 'File deleted successfully',
    },
    NOT_FOUND: {
      code: 'FILE_NOT_FOUND',
      message: 'File not found.',
    },
    PARENT_MUST_BE_FOLDER: {
      code: 'PARENT_MUST_BE_FOLDER',
      message: 'The specified parent must be a folder.',
    },
    INVALID_PARENT: {
      code: 'INVALID_PARENT',
      message:
        'A folder cannot be moved inside itself or one of its subfolders.',
    },
  },
} as const;
