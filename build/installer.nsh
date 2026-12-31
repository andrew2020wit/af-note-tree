# electron-builder includes this file into the installer for Windows. It comes before the libraries of
# NSIS, so everything that needs them is inside macros.

!ifndef BUILD_UNINSTALLER
  # After the choice of the user of the program, so that the next page shows the right folder.
  !define MUI_PAGE_CUSTOMFUNCTION_LEAVE useCurrentFolderName

  # An installation for all users skips that choice. Besides, the folder can be changed by hand.
  !macro customPageAfterChangeDir
    Page custom useCurrentFolderName
  !macroend
!endif

!macro customHeader
  # The default name is “Uninstall af-note-tree.exe”.
  !undef UNINSTALL_FILENAME
  !define UNINSTALL_FILENAME "uninstall-af-note-tree.exe"

  !ifndef BUILD_UNINSTALLER
    # Versions up to 1.6.0 were installed into the folder “AF Note Tree”, and the installer offers the
    # folder of the previous version. The new version goes next to it, then the installer removes the
    # previous one.
    Function useCurrentFolderName
      ${GetFileName} "$INSTDIR" $0

      ${if} $0 == "AF Note Tree"
        # The installer looks for a running program only in the new folder. Windows does not let anyone
        # write to the file of a running program.
        ${if} ${FileExists} "$INSTDIR\AF Note Tree.exe"
          tryAgain:
          ClearErrors
          FileOpen $1 "$INSTDIR\AF Note Tree.exe" a

          ${if} ${Errors}
            MessageBox MB_RETRYCANCEL|MB_ICONEXCLAMATION "$(appCannotBeClosed)" IDRETRY tryAgain
            Quit
          ${endIf}

          FileClose $1
        ${endIf}

        ${GetParent} "$INSTDIR" $0
        StrCpy $INSTDIR "$0\af-note-tree"
      ${endIf}
    FunctionEnd
  !endif
!macroend
