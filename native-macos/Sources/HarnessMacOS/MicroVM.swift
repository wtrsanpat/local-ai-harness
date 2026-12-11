import Foundation
#if canImport(Virtualization)
import Virtualization
#endif

/// Manages lightweight ARM64 Linux microVMs using Apple's native Virtualization.framework
/// with VirtioFS workspace sharing and ~1s boot times on Apple Silicon.
enum MicroVMController {
    static func describeCapabilities() -> String {
        #if canImport(Virtualization)
        let supported = VZVirtualMachine.isSupported
        return "{\"virtualization_supported\":\(supported),\"arch\":\"arm64\",\"backend\":\"apple_virtualization_framework\"}"
        #else
        return "{\"virtualization_supported\":false,\"arch\":\"unknown\",\"backend\":\"unsupported\"}"
        #endif
    }

    #if canImport(Virtualization)
    static func buildLinuxConfiguration(
        kernelPath: URL,
        initrdPath: URL?,
        workspaceHostDir: URL,
        cpuCount: Int,
        memoryGB: UInt64
    ) throws -> VZVirtualMachineConfiguration {
        let config = VZVirtualMachineConfiguration()
        config.cpuCount = max(1, min(cpuCount, VZVirtualMachineConfiguration.maximumAllowedCPUCount))
        config.memorySize = memoryGB * 1024 * 1024 * 1024

        let bootLoader = VZLinuxBootLoader(kernelURL: kernelPath)
        bootLoader.initialRamdiskURL = initrdPath
        bootLoader.commandLine = "console=hvc0 root=/dev/vda rw quiet"
        config.bootLoader = bootLoader

        // VirtioFS share for project workspace
        let sharedDir = VZSharedDirectory(url: workspaceHostDir, readOnly: false)
        let share = VZSingleDirectoryShare(directory: sharedDir)
        let fsDevice = VZVirtioFileSystemDeviceConfiguration(tag: "workspace")
        fsDevice.share = share
        config.directorySharingDevices = [fsDevice]

        // Virtio NAT networking + entropy
        let net = VZVirtioNetworkDeviceConfiguration()
        net.attachment = VZNATNetworkDeviceAttachment()
        config.networkDevices = [net]
        config.entropyDevices = [VZVirtioEntropyDeviceConfiguration()]

        try config.validate()
        return config
    }
    #endif
}
